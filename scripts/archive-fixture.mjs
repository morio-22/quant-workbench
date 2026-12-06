import {DatabaseSync} from 'node:sqlite'
export function fixtureArchive(path){
  const db=new DatabaseSync(path)
  try{
    db.exec(`CREATE TABLE meta(key TEXT PRIMARY KEY,value TEXT);
      CREATE TABLE symbols(code TEXT PRIMARY KEY,exchange TEXT,kind TEXT,first TEXT,last TEXT,total INTEGER,valid INTEGER,invalid INTEGER,zero INTEGER,hash TEXT);
      CREATE TABLE bars(code TEXT,date TEXT,open REAL,high REAL,low REAL,close REAL,volume INTEGER,amount REAL,status TEXT,PRIMARY KEY(code,date));
      INSERT INTO bars VALUES ('600519','2024-01-02',10,11,9,10,100,1000,'ok'),('600519','2024-01-03',11,12,10,11,100,1100,'ok');`)
    const meta={start:'2024-01-02',end:'2024-01-03',calendarDays:2,rowCount:2,validCount:2,invalidCount:0,zeroCount:0,symbolCount:1,datasetHash:'a'.repeat(64),source:'Synthetic test fixture',adjustment:'unknown'}
    const insert=db.prepare('INSERT INTO meta VALUES (?,?)')
    for(const [key,value] of Object.entries(meta)) insert.run(key,String(value))
    db.prepare('INSERT INTO symbols VALUES(?,?,?,?,?,?,?,?,?,?)').run('600519','SH','stock',meta.start,meta.end,2,2,0,0,'b'.repeat(64))
  }finally{db.close()}
}
