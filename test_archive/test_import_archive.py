"""离线测试。合成的行情配合存档格式的固定结构字节，无需原项目。"""
from pathlib import Path
import base64
import datetime as dt
import gzip
import hashlib
import json
import sqlite3
import struct
import sys
import tempfile
import unittest
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import import_archive as imp

# 存档固定的序列化头、类型及字段布局，去除了日期和全部行情载荷。
FRAME = zlib.decompress(base64.b64decode(
    "eJyFU11r1EAUTXYzUatSChb1ReiDNZUSWvDBB6HQiqBjU/C9hEl2upOYTJZkpnWhBX1odWHeev1P/hF/h95JsrK1Fe"
    "dhPu+559zLmc/e9/eN0w6zMmFyxJowrWoeHtWs5GDuvGaKvWn3l7DxBc4gMCQe4SWY1cX4TCpeS1Y0YO7tFlX6cZ9J"
    "NuZ1BwsOEffoavyIf+JNmLAGaZZiyU/it/YOAeKuIfO9JfR6PqnLybSDl7pQGatrNkW+uOZpJRtV61QhxJA2EMwtpG"
    "tDLoE657DnJvAVPkBAXeqfg1g1ZKSmE1uZGRy8hNm37nVo3FOIoujdLxztRHcUJDNbA0mLygr2RDYWYIZFdYKHasIl"
    "GP+4KrRtms/KSksFHFHGk7Z5kb7A3OK+WMaCxIp4IB5aSeJxL2j/p4unNcthUWLTkEZlCGxxHK+vQShB0AWIJ2ZwdE"
    "X8q7/EO1b87g/qOGBTX8vj/smTLeTJ1weOc1OiYLlL1Ir6Z0GUzOsRT8W6eCYC8byr7H+toPNOiA22AOBn2NitcPtF"
    "uN2ZgqF9QCwZP7F2awCp7L1/zAqNL/ka6je3y3Ed4ztG3qQw38Kg2V7g9MPt10G/DvuV9KutWyNLHmFEvmmng5Ym0R"
    "kaUqL7SVNkqfUU9SihriXTXDetFWK0G/4pa+f5/4pLrljr70PQSfgbdzpNnA=="
))
EXCLUDED = set(['2024-01-01', '2024-02-09', '2024-02-12', '2024-02-13', '2024-02-14', '2024-02-15', '2024-02-16', '2024-04-04', '2024-04-05', '2024-05-01', '2024-05-02', '2024-05-03', '2024-06-10', '2024-09-16', '2024-09-17', '2024-10-01', '2024-10-02', '2024-10-03', '2024-10-04', '2024-10-07', '2025-01-01', '2025-01-28', '2025-01-29', '2025-01-30', '2025-01-31', '2025-02-03', '2025-02-04', '2025-04-04', '2025-05-01', '2025-05-02', '2025-05-05', '2025-06-02', '2025-10-01', '2025-10-02', '2025-10-03', '2025-10-06', '2025-10-07', '2025-10-08'])
DAYS = [d.isoformat() for d in (dt.date(2024, 1, 1) + dt.timedelta(days=i) for i in range(731))
        if d.weekday() < 5 and d.isoformat() not in EXCLUDED]


def mock_file():
    index = b''.join(b'\x8c\x08' + d.replace('-', '').encode('ascii') + b'\x94' for d in DAYS)
    floats = [[20.] * 485, [22.] * 485, [19.] * 485, [21.] * 485, [86000.] * 485]
    volume = [40] * 485
    floats[0][0] = 0.
    volume[0] = volume[1] = 0
    floats[1][-1] = 19.5
    return (FRAME[:403] + index + FRAME[403:494]
            + b''.join(struct.pack('<485d', *values) for values in floats)
            + FRAME[494:567] + struct.pack('<485q', *volume) + FRAME[567:])


class ArchiveImport(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.source = self.root / 'archive'
        self.source.mkdir()
        self.destination = self.root / 'output'
        self.calendar = self.root / 'cal.json'
        self.calendar.write_text(json.dumps({'trade_dates': DAYS}), encoding='utf8')
        self.raw = mock_file()
        self.sample = self.source / '000905.SZ.pkl'
        self.sample.write_bytes(gzip.compress(self.raw))

    def build(self):
        return imp.build(self.source, self.calendar, self.destination)

    def test_price_order_invalid_priority_and_exchange_collision(self):
        (self.source / '000905.SH.pkl').write_bytes(gzip.compress(self.raw))
        report = self.build()
        self.assertEqual(report['rowCount'], 970)
        self.assertEqual(report['invalidCount'], 4)
        self.assertEqual(report['zeroCount'], 2)
        self.assertEqual(report['validCount'], 964)
        self.assertEqual(report['adjustment'], 'unknown')
        self.assertEqual(report['datasetHash'], json.loads(
            (self.destination / 'import-report.json').read_text(encoding='utf8'))['datasetHash'])
        db = sqlite3.connect(self.destination / 'market.sqlite')
        self.addCleanup(db.close)
        self.assertEqual(db.execute('SELECT code, exchange, kind, first, last, valid, invalid, zero '
                                    'FROM symbols ORDER BY code').fetchall(),
                         [('000905', 'SZ', 'stock', '2024-01-04', '2025-12-30', 482, 2, 1),
                          ('000905.SH', 'SH', 'index', '2024-01-04', '2025-12-30', 482, 2, 1)])
        rows = db.execute("SELECT date, open, high, low, close, volume, amount, status FROM bars "
                          "WHERE code = '000905' ORDER BY date LIMIT 3").fetchall()
        self.assertEqual(rows[0][-1], 'invalid')
        self.assertEqual(rows[1][-1], 'no_volume')
        self.assertEqual(rows[2], ('2024-01-04', 21., 22., 19., 20., 40, 86000., 'ok'))
        self.assertEqual(db.execute("SELECT hash FROM symbols WHERE code='000905'").fetchone()[0],
                         hashlib.sha256(self.sample.read_bytes()).hexdigest())

    def test_refuse_unknown_layout_and_hostile_bytes_without_execution(self):
        marker = self.root / 'touched'
        for bad in [self.raw + b'0', self.raw[:-1], bytes(1000000),
                    self.raw.replace(b'close', b'price'), self.raw.replace(b'20240102', b'20240103'),
                    self.raw.replace(b'f8', b'i8'), self.raw.replace(b'R', b'0', 1),
                    b'cbuiltins\neval\n(Vopen("' + marker.as_posix().encode() + b'", "w")\ntR.']:
            with self.subTest(size=len(bad)):
                self.sample.write_bytes(gzip.compress(bad))
                with self.assertRaises(ValueError):
                    self.build()
                self.assertFalse(marker.exists())
                self.assertFalse((self.destination / 'market.sqlite').exists())

    def test_corruption_does_not_replace_previous_database(self):
        report = self.build()
        files = [self.destination / name for name in ('market.sqlite', 'import-report.json')]
        previous = [file.read_bytes() for file in files]
        self.sample.write_bytes(gzip.compress(self.raw)[:-5])
        with self.assertRaises(ValueError):
            self.build()
        self.assertEqual(previous, [file.read_bytes() for file in files])
        self.assertEqual(len(report['datasetHash']), 64)

    def test_calendar_must_match_all_485_dates(self):
        self.calendar.write_text(json.dumps({'trade_dates': DAYS[1:]}), encoding='utf8')
        with self.assertRaises(ValueError):
            self.build()

    def test_instrument_identity_rejects_unknown_suffix_and_codes(self):
        for name in ('100002.SH.pkl', '000001.SH.pkl', '600519.SZ.pkl', '000001.BJ.pkl'):
            new = self.source / name
            self.sample.rename(new)
            with self.assertRaises(ValueError):
                self.build()
            new.rename(self.sample)


if __name__ == '__main__':
    unittest.main()
