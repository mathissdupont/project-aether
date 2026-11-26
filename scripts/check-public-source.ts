import {execFileSync} from 'node:child_process';
import {existsSync,lstatSync,readFileSync} from 'node:fs';
import {parse} from 'dotenv';
const staged=process.argv.includes('--staged');
const files=[...new Set(execFileSync('git',['ls-files','--cached',...(staged?[]:['--others','--exclude-standard']),'-z'],{encoding:'utf8'}).split('\0').filter(Boolean))];
const local=existsSync('.env')?parse(readFileSync('.env')):{};
const secrets=Object.entries(local).filter(([key,value])=>/PASSWORD|SECRET|TOKEN|PRIVATE_KEY|DATABASE_URL/.test(key)&&value.length>=12).map(([,value])=>value);
const problems:string[]=[];
for(const file of files){
  if(/(^|\/)(Ofisma|node_modules|dist|artifacts|backups|\.neon)(\/|$)/i.test(file)||/(^|\/)\.env($|\.(?!example$))|\.(dump|backup|pem|key|p12|pfx|log|docx)$/i.test(file))problems.push(`${file}: private/local artifact`);
  if(!staged&&!existsSync(file))continue;
  if(existsSync(file)){const stat=lstatSync(file);if(stat.isSymbolicLink()){problems.push(`${file}: symlink requires review`);continue;}if(!stat.isFile())continue;if(stat.size>10*1024*1024){problems.push(`${file}: unexpectedly large file`);continue;}}
  const source=staged?execFileSync('git',['show',`:${file}`],{maxBuffer:16*1024*1024}).toString('utf8'):readFileSync(file,'utf8');
  if(secrets.some(secret=>source.includes(secret)))problems.push(`${file}: matches a local credential`);
  if(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[A-Z0-9]{16}/.test(source))problems.push(`${file}: possible credential`);
}
if(problems.length){console.error(problems.join('\n'));process.exitCode=1;}else console.log(`Public source check passed: ${files.length} files; no local credentials or excluded artifacts found.`);
