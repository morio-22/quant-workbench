"""严格读取 2024–2025 日线存档，构建只供本地研究使用的 SQLite 文件。

仅支持本次审核过的固定二进制布局。绝不反序列化对象、导入旧代码或访问网络。
python -I -B scripts/import_archive.py /path/to/stock_quant
"""
import argparse
import datetime
import gzip
import hashlib
import io
import json
import math
import os
from pathlib import Path
import pickletools
import re
import sqlite3
import struct
import tempfile
import zlib
from contextlib import closing

# 每个标的均有相同的 485 个交易日，列顺序为 close/high/low/open/volume/amount。
# 仅允许以下两个数值区有变化。其余布局、类型、索引日期及所有指令须匹配已审核的结构摘要。
SIZE = 29527
N = 485
FLOATS = slice(5829, 25229)     # 5 × 485 个小端 float64
VOLUMES = slice(25302, 29182)   # 1 × 485 个小端 int64，不推断手或股
LAYOUT_HASH = '1e6e1f07c01fa77a271e6c7b1f28a6f4be1badf337bf7e0794d0b1e42dc6d9ae'
DDL = """
CREATE TABLE bars (
  code TEXT NOT NULL, date TEXT NOT NULL,
  open REAL, high REAL, low REAL, close REAL, volume INTEGER, amount REAL,
  status TEXT NOT NULL CHECK(status IN ('ok','invalid','no_volume')),
  PRIMARY KEY (code,date)
) WITHOUT ROWID;
CREATE TABLE symbols (
  code TEXT PRIMARY KEY, exchange TEXT NOT NULL, kind TEXT NOT NULL,
  first TEXT, last TEXT, total INTEGER NOT NULL, valid INTEGER NOT NULL,
  invalid INTEGER NOT NULL, zero INTEGER NOT NULL, hash TEXT NOT NULL,
  CHECK (valid+invalid+zero=total)
);
CREATE TABLE meta (key TEXT PRIMARY KEY,value TEXT NOT NULL);
"""


def sha256(value):
    return hashlib.sha256(value).hexdigest()


def read_limited(path, limit):
    if path.is_symlink() or not path.is_file():
        raise ValueError(f'{path.name} 必须是普通文件')
    with path.open('rb') as src:
        content = src.read(limit + 1)
    if len(content) > limit:
        raise ValueError(f'{path.name} 文件超过限制')
    return content


def trading_days(path):
    dates = json.loads(read_limited(path, 2_000_000))['trade_dates']
    days = [x for x in dates if '2024-01-01' <= x <= '2025-12-31']
    if len(days) != N or sorted(set(days)) != days:
        raise ValueError('日历须包含 485 个递增且不重复的存档交易日')
    for day in days:
        if datetime.date.fromisoformat(day).isoformat() != day:
            raise ValueError('日历日期格式无效')
    return days


def instrument(path):
    # 深市股票和沪市指数存在同号。股票保留六位，指数必须明确交易所。
    if path.name == '000905.SH.pkl':
        return '000905.SH', 'SH', 'index'
    if not re.fullmatch(r'(?:[03][0-9]{5}\.SZ|6[0-9]{5}\.SH)\.pkl', path.name):
        raise ValueError(f'存档代码或交易所未识别：{path.name}')
    code, exchange = path.stem.split('.')
    return code, exchange, 'stock'


def inspect_layout(raw, days):
    """只反汇编一次经散列验证的框架。genops 不调用文件中出现的函数。"""
    ops = list(pickletools.genops(raw))
    names = [op.name for op, _, _ in ops]
    args = [arg for _, arg, _ in ops]
    columns = ['close', 'high', 'low', 'open', 'volume', 'amount']
    matches = (len(ops) == 1391 and args[0] == 4 and names[-1] == 'STOP'
               and args[101:112:2] == columns and args[143] == args[1150] == args[1194] == N
               and args[1154] == 'f8' and args[1198] == 'i8'
               and args[1176] == raw[FLOATS] and args[1219] == raw[VOLUMES]
               and struct.unpack('<5q', args[1348]) == (0, 1, 2, 3, 5))
    if not matches:
        raise ValueError('不支持的日线序列化结构')
    if args[151:1120:2] != [d.replace('-', '') for d in days]:
        raise ValueError('日线索引与本地交易日历不一致')


def unpack_file(path, days, first_file):
    compressed = read_limited(path, 65536)
    try:
        with gzip.GzipFile(fileobj=io.BytesIO(compressed)) as stream:
            raw = stream.read(SIZE + 1)
    except (EOFError, OSError, zlib.error) as error:
        raise ValueError(f'{path.name} 不是有效的 gzip 存档') from error
    layout = raw[:FLOATS.start] + raw[FLOATS.stop:VOLUMES.start] + raw[VOLUMES.stop:]
    if len(raw) != SIZE or sha256(layout) != LAYOUT_HASH:
        raise ValueError(f'{path.name} 类型、列顺序、日期或字节布局与已审核存档不一致')
    if first_file:
        inspect_layout(raw, days)
    close, high, low, opening, amount = [
        struct.unpack_from('<485d', raw, FLOATS.start + i * N * 8) for i in range(5)]
    volume = struct.unpack_from('<485q', raw, VOLUMES.start)
    return sha256(compressed), zip(days, opening, high, low, close, volume, amount)


def import_symbol(db, path, days, first_file):
    code, exchange, kind = instrument(path)
    digest, values = unpack_file(path, days, first_file)
    valid = invalid = zero = 0
    first = last = None
    rows = []
    for date, opening, high, low, close, volume, amount in values:
        prices = (opening, high, low, close)
        if (not all(math.isfinite(p) and p > 0 for p in prices)
                or high < max(opening, close) or low > min(opening, close)):
            status = 'invalid'
            invalid += 1
        elif volume <= 0:
            status = 'no_volume'
            zero += 1
        else:
            first = first or date
            last = date
            status = 'ok'
            valid += 1
        # 非有限浮点值不能用 JSON 无损表示。设为 NULL，绝不补价格。
        if status == 'invalid':
            opening, high, low, close = (p if math.isfinite(p) else None for p in prices)
        if not math.isfinite(amount):
            amount = None
        rows.append((code, date, opening, high, low, close, volume, amount, status))
    db.executemany('INSERT INTO bars VALUES (?,?,?,?,?,?,?,?,?)', rows)
    db.execute('INSERT INTO symbols VALUES (?,?,?,?,?,?,?,?,?,?)',
               (code, exchange, kind, first, last, N, valid, invalid, zero, digest))
    return digest


def write_database(files, days, db_path):
    dataset = hashlib.sha256()
    with closing(sqlite3.connect(db_path)) as db:
        db.execute('PRAGMA page_size=8192')
        db.execute('PRAGMA cache_size=-32768')
        db.executescript(DDL)
        with db:
            for i, path in enumerate(files):
                digest = import_symbol(db, path, days, first_file=(i == 0))
                dataset.update(f'{path.name}\t{digest}\n'.encode('ascii'))
                if (i + 1) % 500 == 0:
                    print(f'{i + 1}/{len(files)}', flush=True)
            number, stocks, indices, total, valid, invalid, zero, clean, empty = db.execute("""
                SELECT COUNT(*), SUM(kind='stock'), SUM(kind='index'), SUM(total), SUM(valid),
                       SUM(invalid), SUM(zero), SUM(valid=total), SUM(valid=0) FROM symbols
            """).fetchone()
            stats = dict(start=days[0], end=days[-1], source='本地日线存档 · 2024–2025',
                         adjustment='unknown', symbolCount=number, stockCount=stocks, indexCount=indices,
                         rowCount=total, validCount=valid, invalidCount=invalid, zeroCount=zero,
                         cleanSymbolCount=clean, emptySymbolCount=empty, calendarDays=len(days),
                         datasetHash=dataset.hexdigest(), volumeUnit='unknown', schemaVersion=1)
            db.executemany('INSERT INTO meta VALUES (?,?)', [(k, str(v)) for k, v in stats.items()])
        if db.execute('PRAGMA quick_check').fetchall() != [('ok',)]:
            raise ValueError('SQLite 完整性检查失败')
        counted = dict(db.execute('SELECT status, COUNT(*) FROM bars GROUP BY status'))
        if any(counted.get(status, 0) != expected for status, expected in
               [('ok', valid), ('invalid', invalid), ('no_volume', zero)]):
            raise ValueError('行数与质量统计不匹配')
    return stats


def build(source, calendar, destination, work_dir=None):
    if not source.is_dir() or source.is_symlink():
        raise ValueError('每日行情源必须是普通目录')
    files = sorted(source.glob('*.pkl'), key=lambda path: path.name)
    if not files:
        raise ValueError('没有日线文件')
    for path in files:
        instrument(path)
    days = trading_days(calendar)
    destination.mkdir(exist_ok=True, parents=True)
    # 先构建临时库。格式或校验失败时，保留原库和上次统计原样。
    with tempfile.TemporaryDirectory(dir=work_dir or destination) as tmp:
        stage = Path(tmp)
        db_path = stage / 'market.sqlite'
        report_path = stage / 'import-report.json'
        stats = write_database(files, days, db_path)
        report = dict(stats, notes=[
            '仅导入日线与日期索引。原始供应商、复权方式和量额单位未核验。缺少逐日涨跌停和停复牌标识。',
            'invalid 表示价格非正、非有限或高低价逻辑异常。先标 invalid，再将余下无正成交量的行标为 no_volume，两者不重计。仅 ok 可供计算。',
            '首末有效日期仅根据 ok 行统计，不能认作上市或退市日。不能将无法交易的占位行都认作停牌。',
            '000905 为深市股票，000905.SH 为沪市指数。代码碰撞按交易所隔离。',
            'datasetHash 为按文件名升序拼接文件名、制表符、压缩文件 SHA-256 十六进制值和换行符后的 UTF-8 SHA-256。',
        ])
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
        os.replace(db_path, destination / db_path.name)
        os.replace(report_path, destination / report_path.name)
    return stats


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path, help='旧项目顶层目录，仅访问固定子目录和交易日历')
    parser.add_argument('--output', type=Path, default=Path(__file__).resolve().parents[1] / 'data')
    parser.add_argument('--work-dir', type=Path, help='与输出目录同一磁盘的已有临时目录')
    args = parser.parse_args()
    source = args.root / 'stock_quant/data/1d_bar/2026-03-02'
    calendar = args.root / 'position_manager/trade_calendar.json'
    if len(list(source.glob('*.pkl'))) != 5192:
        parser.error('此导入器只接收完整的 5,192 份历史日线存档')
    if args.output.resolve().is_relative_to(args.root.resolve()):
        parser.error('不能写入旧项目目录')
    if args.work_dir and args.work_dir.resolve().is_relative_to(args.root.resolve()):
        parser.error('不能在旧项目存放临时库')
    print(json.dumps(build(source, calendar, args.output, args.work_dir), ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
