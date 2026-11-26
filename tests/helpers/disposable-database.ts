import type {Pool} from 'pg';
/** Pool.end() may resolve before PostgreSQL observes every socket disconnect. */
export async function dropDisposableDatabase(admin:Pool,name:string){
  if(!/^aether_test_[a-f0-9]{32}$/.test(name))throw new Error('Unsafe cleanup target');
  const url=new URL(admin.options.connectionString!);
  if(!['localhost','127.0.0.1'].includes(url.hostname))throw new Error('Cleanup requires local PostgreSQL');
  for(let attempt=0;attempt<100;attempt++){
    const result=await admin.query<{count:number}>('SELECT count(*)::integer AS count FROM pg_stat_activity WHERE datname=$1',[name]);
    if(result.rows[0].count===0){await admin.query(`DROP DATABASE IF EXISTS "${name}"`);return;}
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  throw new Error('Disposable database still has open connections; refusing forced cleanup');
}
