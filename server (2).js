// CLASSROOM CARE - Express API. LOCAL MODE: JSON file DB + disk uploads.
// PRODUCTION: swap the `store` and `saveImage` adapters below for Azure SQL (mssql) and Azure Blob (@azure/storage-blob).
const express=require('express'),crypto=require('crypto'),fs=require('fs'),path=require('path');
const app=express(),PORT=process.env.PORT||3000;
const DB=path.join(__dirname,'data','db.json'),UP=path.join(__dirname,'uploads');
fs.mkdirSync(UP,{recursive:true});fs.mkdirSync(path.dirname(DB),{recursive:true});
app.use(express.json({limit:'4mb'}));app.use('/uploads',express.static(UP));app.use(express.static(path.join(__dirname,'public')));

const hash=(p,s=crypto.randomBytes(8).toString('hex'))=>s+':'+crypto.scryptSync(p,s,32).toString('hex');
const ok=(p,h)=>hash(p,h.split(':')[0])===h;
const now=()=>new Date().toISOString();
const uid=()=>crypto.randomBytes(6).toString('hex');

// ---- store adapter (local) ----
const store={
  load(){ if(!fs.existsSync(DB)) this.save(seed()); return JSON.parse(fs.readFileSync(DB,'utf8')); },
  save(d){ fs.writeFileSync(DB,JSON.stringify(d,null,2)); }
};
function seed(){
  const U=(name,email,role,extra={})=>({id:uid(),name,email,role,pass:hash('password123'),...extra});
  const s=U('Aarav Sharma','student@demo.com','student',{regNo:'21BCE1001',dept:'CSE'});
  const a=U('Admin Office','admin@demo.com','admin'),f1=U('Ramesh Kumar','staff@demo.com','staff'),f2=U('Sunita Devi','staff2@demo.com','staff');
  const mk=(id,cat,title,desc,pr,room,st,staff,days)=>({id,studentId:s.id,studentName:s.name,regNo:s.regNo,dept:'CSE',room,category:cat,title,description:desc,priority:pr,status:st,assignedTo:staff?.id||null,assignedName:staff?.name||null,image:null,createdAt:new Date(Date.now()-days*864e5).toISOString(),
    history:[{status:'Submitted',note:'Complaint submitted',at:new Date(Date.now()-days*864e5).toISOString()},...(st!=='Submitted'?[{status:st,note:'Status updated',at:now()}]:[])]});
  return{users:[s,a,f1,f2],notes:[],issues:[
    mk('CC-2025-1001','Fan','Ceiling fan not working','Fan in the 2nd row stopped rotating.','High','B-204','In Progress',f1,3),
    mk('CC-2025-1002','Projector','Projector shows blue screen','HDMI input gives no signal.','Medium','A-101','Under Review',null,2),
    mk('CC-2025-1003','Wi-Fi','Wi-Fi very slow','Cannot load LMS during lectures.','Low','C-305','Resolved',f2,8),
    mk('CC-2025-1004','Furniture','Broken bench','Two benches have broken legs.','Medium','B-210','Submitted',null,0)]};
}
const sessions=new Map();
const pub=u=>({id:u.id,name:u.name,email:u.email,role:u.role,regNo:u.regNo,dept:u.dept});
const auth=(...roles)=>(req,res,next)=>{
  const id=sessions.get((req.headers.authorization||'').replace('Bearer ',''));
  const d=store.load();const u=d.users.find(x=>x.id===id);
  if(!u) return res.status(401).json({error:'Please log in.'});
  if(roles.length&&!roles.includes(u.role)) return res.status(403).json({error:'Access denied.'});
  req.u=u;req.d=d;next();
};
const notify=(d,userId,text)=>d.notes.push({id:uid(),userId,text,read:false,at:now()});
const STATUS=['Submitted','Under Review','In Progress','Resolved'];

app.post('/api/register',(req,res)=>{
  const{name,email,password,regNo,dept}=req.body||{};
  if(!name||name.trim().length<2) return res.status(400).json({error:'Enter your full name.'});
  if(!/^\S+@\S+\.\S+$/.test(email||'')) return res.status(400).json({error:'Enter a valid email.'});
  if(!password||password.length<6) return res.status(400).json({error:'Password must be at least 6 characters.'});
  if(!regNo||!dept) return res.status(400).json({error:'Registration number and department are required.'});
  const d=store.load();
  if(d.users.some(u=>u.email===email.toLowerCase())) return res.status(409).json({error:'Email already registered.'});
  const u={id:uid(),name:name.trim(),email:email.toLowerCase(),role:'student',regNo,dept,pass:hash(password)};
  d.users.push(u);store.save(d);res.json({ok:true});
});
app.post('/api/login',(req,res)=>{
  const{email,password}=req.body||{};const d=store.load();
  const u=d.users.find(x=>x.email===(email||'').toLowerCase());
  if(!u||!ok(password||'',u.pass)) return res.status(401).json({error:'Invalid email or password.'});
  const t=crypto.randomBytes(24).toString('hex');sessions.set(t,u.id);res.json({token:t,user:pub(u)});
});
app.post('/api/logout',(req,res)=>{sessions.delete((req.headers.authorization||'').replace('Bearer ',''));res.json({ok:true});});
app.get('/api/me',auth(),(req,res)=>res.json(pub(req.u)));

// image adapter (local disk). Azure: upload buffer to Blob container and return blob URL.
function saveImage(dataUrl){
  const m=/^data:(image\/(png|jpeg|webp));base64,(.+)$/.exec(dataUrl||'');
  if(!m) throw new Error('Image must be PNG, JPG or WebP.');
  const buf=Buffer.from(m[3],'base64');
  if(buf.length>2*1024*1024) throw new Error('Image must be under 2 MB.');
  const name=uid()+'.'+(m[2]==='jpeg'?'jpg':m[2]);fs.writeFileSync(path.join(UP,name),buf);return '/uploads/'+name;
}
app.post('/api/issues',auth('student'),(req,res)=>{
  const b=req.body||{};
  for(const k of['room','category','title','description','priority']) if(!b[k]||!String(b[k]).trim()) return res.status(400).json({error:`${k} is required.`});
  if(b.title.length<5) return res.status(400).json({error:'Title is too short.'});
  if(b.description.length<10) return res.status(400).json({error:'Please describe the issue in more detail.'});
  if(!['Low','Medium','High'].includes(b.priority)) return res.status(400).json({error:'Invalid priority.'});
  let image=null;try{ if(b.image) image=saveImage(b.image); }catch(e){return res.status(400).json({error:e.message});}
  const d=req.d;const id=`CC-${new Date().getFullYear()}-${1000+d.issues.length+1+Math.floor(Math.random()*90)}`;
  const issue={id,studentId:req.u.id,studentName:b.name||req.u.name,regNo:b.regNo||req.u.regNo,dept:b.dept||req.u.dept,room:b.room,category:b.category,title:b.title,description:b.description,priority:b.priority,status:'Submitted',assignedTo:null,assignedName:null,image,createdAt:now(),history:[{status:'Submitted',note:'Complaint submitted',at:now()}]};
  d.issues.unshift(issue);d.users.filter(u=>u.role==='admin').forEach(a=>notify(d,a.id,`New ${b.priority} priority issue ${id}: ${b.title}`));
  notify(d,req.u.id,`Your complaint ${id} was submitted successfully.`);store.save(d);res.json(issue);
});
app.get('/api/issues',auth(),(req,res)=>{
  let l=req.d.issues;
  if(req.u.role==='student') l=l.filter(i=>i.studentId===req.u.id);
  if(req.u.role==='staff') l=l.filter(i=>i.assignedTo===req.u.id);
  res.json(l);
});
app.get('/api/issues/:id',auth(),(req,res)=>{
  const i=req.d.issues.find(x=>x.id===req.params.id.toUpperCase().trim());
  if(!i||(req.u.role==='student'&&i.studentId!==req.u.id)||(req.u.role==='staff'&&i.assignedTo!==req.u.id)) return res.status(404).json({error:'No complaint found with that ID.'});
  res.json(i);
});
app.patch('/api/issues/:id',auth('admin','staff'),(req,res)=>{
  const d=req.d,i=d.issues.find(x=>x.id===req.params.id);if(!i) return res.status(404).json({error:'Not found.'});
  const{status,assignTo,note}=req.body||{};
  if(req.u.role==='staff'&&i.assignedTo!==req.u.id) return res.status(403).json({error:'Not assigned to you.'});
  if(assignTo!==undefined&&req.u.role==='admin'){
    const s=d.users.find(u=>u.id===assignTo&&u.role==='staff');if(!s) return res.status(400).json({error:'Invalid staff member.'});
    i.assignedTo=s.id;i.assignedName=s.name;i.history.push({status:i.status,note:`Assigned to ${s.name}`,at:now()});
    notify(d,s.id,`You were assigned ${i.id}: ${i.title}`);
  }
  if(status){
    if(!STATUS.includes(status)) return res.status(400).json({error:'Invalid status.'});
    i.status=status;i.history.push({status,note:note||'Status updated by '+req.u.name,at:now()});
    notify(d,i.studentId,`Complaint ${i.id} is now "${status}".`);
  }
  store.save(d);res.json(i);
});
app.get('/api/staff',auth('admin'),(req,res)=>res.json(req.d.users.filter(u=>u.role==='staff').map(pub)));
app.get('/api/notifications',auth(),(req,res)=>res.json(req.d.notes.filter(n=>n.userId===req.u.id).reverse().slice(0,20)));
app.post('/api/notifications/read',auth(),(req,res)=>{req.d.notes.forEach(n=>{if(n.userId===req.u.id)n.read=true});store.save(req.d);res.json({ok:true});});
app.get('/api/health',(q,r)=>r.json({ok:true,mode:process.env.STORAGE_MODE||'local'}));
app.listen(PORT,()=>console.log(`Classroom Care running at http://localhost:${PORT}`));
