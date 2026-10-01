// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { handleRequest } from '../../worker/index';
import type { Access, Document, Store } from '../../server/store';
function fixture() {
  const states = new Map<string, Access>(), docs = new Map<string, Document>();
  const store: Store = {
    revision: async () => [...states.values()].reduce((sum, state) => sum + state.version, 0),
    access: async id => states.get(id) ?? {version:0,blocked:false},
    revoke: async (id,blocked) => { states.set(id,{version:(states.get(id)?.version ?? 0)+1,blocked:blocked??states.get(id)?.blocked??false}); },
    block: async (id,blocked) => { states.set(id,{...states.get(id)!,blocked}); },
    acquire:async id=>{const old=await store.access(id);await store.revoke(id,true);return {version:old.version+1,previous:old.blocked};},
    release:async(id,version,blocked)=>{await store.block(id,blocked);},
    get: async <T>(key:string) => (docs.get(key) as Document<T>) ?? null,
    put: async (key,value,version) => { docs.set(key,{value:value as Record<string,unknown>,version:version+1}); return version+1; },
    remove: async key => {docs.delete(key);}, close: () => {},
  };
  let admin = true, failDelete = false;
  const backend = vi.fn(async (request:Request) => {
    const url=new URL(request.url);
    const data = url.pathname === '/api/login' ? {token:'secret.jwt'}
      : url.pathname === '/api/my/loginUserInfo' ? {userId:admin?1:2,email:admin?'root@example.com':'user@example.com',permKeys:admin?['*']:[],name:'Name'}
      : url.pathname === '/api/user/list' ? {list:[{userId:2,email:'user@example.com',status:0,type:2,password:'HASH',salt:'SALT'},{userId:1,email:'root@example.com',status:0,type:0}],total:2}
      : url.pathname === '/api/allEmail/list' ? {list:[{emailId:77,userId:2,userEmail:'user@example.com',content:'<p>Hello</p>',attList:[{attId:5,key:'attachments/5',filename:'报告.html'}]},{emailId:76,userId:3,userEmail:'user@example.com.evil'}],total:99}
      : url.pathname === '/api/email/attList' ? [{attId:5,key:'attachments/5',filename:'报告.html'}] : null;
    if(url.pathname === '/api/user/delete' && failDelete) return Response.json({code:500,message:'failure'}, {status:500});
    if(url.pathname.startsWith('/api/oss/')) return new Response('<script>x</script>',{headers:{'content-type':'text/html'}});
    return Response.json({code:200,data});
  });
  const env = { APP_MODE:'production', BACKEND_API_BASE:'https://backend.example/api', SESSION_SECRET:'a'.repeat(64), MAIL_BACKEND:{fetch:backend}, STORE:store };
  let cookie='';
  const call = (path:string,method='GET',body?:unknown) => handleRequest(new Request(`https://ui.example${path}`,{method,headers:{cookie,origin:'https://ui.example','content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})}),env);
  const login=async () => {const r=await call('/api/login','POST',{email:'user@example.com',password:'long-password'}); cookie=r.headers.get('set-cookie')?.split(';')[0]??''; return r;};
  return {env,store,backend,call,login,getCookie:()=>cookie,setCookie:(s:string)=>cookie=s,user:()=>admin=false,failDelete:()=>failDelete=true};
}
describe('portable gateway',()=>{
  it('encrypts login credentials and rejects raw-token cookies',async()=>{
    const f=fixture();const r=await f.login();expect(r.status).toBe(200);expect(f.getCookie()).not.toContain('secret.jwt');expect((await r.json()).data).toBeNull();
    expect((await f.call('/api/my/loginUserInfo')).status).toBe(200);
    f.setCookie('__Host-cloud_mail_session=secret.jwt');expect((await f.call('/api/my/loginUserInfo')).status).toBe(401);
  });
  it('strips password hashes and salts',async()=>{
    const f=fixture();await f.login();const text=await (await f.call('/api/user/list')).text();expect(text).not.toContain('HASH');expect(text).not.toContain('SALT');expect(text).toContain('user@example.com');
  });
  it('rejects ordinary users and cross-origin writes',async()=>{
    const f=fixture();f.user();await f.login();expect((await f.call('/__app/admin/users','POST',{email:'x@example.com',password:'password123456'})).status).toBe(403);
    expect((await handleRequest(new Request('https://ui.example/__app/profile',{method:'PUT',headers:{origin:'https://evil.example',cookie:f.getCookie()},body:'{}'}),f.env)).status).toBe(403);
  });
  it('revokes two sessions and does not revive them on restore',async()=>{
    const f=fixture();f.user();await f.login();const first=f.getCookie();await f.login();const second=f.getCookie();await f.store.revoke('2',true);
    for(const cookie of [first,second]){f.setCookie(cookie);expect((await f.call('/api/email/list')).status).toBe(401);}
    expect((await f.login()).status).toBe(403);await f.store.block('2',false);await f.login();expect((await f.call('/api/email/list')).status).toBe(200);
    f.setCookie(first);expect((await f.call('/api/email/list')).status).toBe(401);
  });
  it('protects root and current administrator',async()=>{
    const f=fixture();await f.login();expect((await f.call('/__app/admin/users/1/status','PUT',{email:'root@example.com',status:1})).status).toBe(403);
  });
  it('retains disabled state on partial deletion',async()=>{
    const f=fixture();await f.login();f.failDelete();const r=await f.call('/__app/admin/users/2','DELETE',{email:'user@example.com',confirmEmail:'user@example.com'});
    expect(r.status).toBe(502);expect(await r.text()).toContain('已停用');expect((await f.store.access('2')).blocked).toBe(true);
  });
  it('filters prefix collisions and wrong-owner detail requests',async()=>{
    const f=fixture();await f.login();const data=(await (await f.call('/__app/admin/mail?userId=2&email=user%40example.com')).json()).data;
    expect(data.list.map((x:{emailId:number})=>x.emailId)).toEqual([77]);expect(data.total).toBeUndefined();expect((await f.call('/__app/admin/mail/76?userId=2&email=user%40example.com')).status).toBe(404);
  });
  it('checks attachments before streaming and forces HTML to download',async()=>{
    const f=fixture();await f.login();const r=await f.call('/__app/files/77/5');expect(r.status).toBe(200);expect(r.headers.get('content-type')).toBe('application/octet-stream');expect(r.headers.get('content-disposition')).toContain("filename*=UTF-8''%E6%8A%A5%E5%91%8A.html");expect((await f.call('/__app/files/77/999')).status).toBe(404);
  });
  it('persists profile across logins without changing upstream names',async()=>{
    const f=fixture();f.user();await f.login();expect((await f.call('/__app/profile','PUT',{nickname:'新昵称',avatar:null,version:0})).status).toBe(200);await f.login();expect((await (await f.call('/__app/profile')).json()).data.nickname).toBe('新昵称');expect(f.backend.mock.calls.every(([r])=>!r.url.includes('setName'))).toBe(true);
  });
  it('fails closed when revocation storage is unavailable',async()=>{
    const f=fixture();await f.login();f.store.access=async()=>{throw new Error('offline');};expect((await f.call('/api/email/list')).status).toBe(503);
  });
});
