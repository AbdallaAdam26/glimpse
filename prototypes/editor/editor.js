import {EditorState, StateField, StateEffect, Transaction} from '@codemirror/state'
import {EditorView, Decoration, WidgetType, lineNumbers, keymap, highlightActiveLine} from '@codemirror/view'
import {history,historyKeymap,defaultKeymap,undo,redo,undoDepth,redoDepth,indentWithTab} from '@codemirror/commands'
import {javascript} from '@codemirror/lang-javascript'
import {foldGutter,codeFolding,foldEffect,unfoldEffect,foldedRanges,foldKeymap,syntaxTree,bracketMatching,syntaxHighlighting,HighlightStyle} from '@codemirror/language'
import {tags} from '@lezer/highlight'
import {searchKeymap,openSearchPanel} from '@codemirror/search'

import diagramPage from '../diagrams/index.html'
const $=s=>document.querySelector(s)
const defaults={theme:'Midnight',size:15,placement:'Inline',lines:2}
let prefs={...defaults}
try{Object.assign(prefs,JSON.parse(localStorage.glimpseEditor))}catch{}
const files={
'session.ts':`import { readCache, writeCache, deleteCache } from "./cache"

export async function createSession(userId: string) {
  const id = crypto.randomUUID()
  const ttl = 3600
  const expires = Date.now() + ttl * 1000
  const session = { userId, expires }
  await writeCache(id, session, ttl)
  return id
}

export async function validateSession(id: string) {
  const session = await readCache(id)
  if (!session) return null

  if (session.expires <= Date.now()) {
    await revokeSession(id)
    return null
  }
  return session.userId
}

export async function revokeSession(id: string) {
  const count = await deleteCache(id)
  return count > 0
}`,
'cache.ts':`import { redis } from "./client"

type Session = { userId: string, expires: number }

export async function readCache(id: string) {
  const key = "session:" + id
  const raw = await redis.get(key)
  if (!raw) return null
  return JSON.parse(raw) as Session
}

export async function writeCache(id: string, data: Session, ttl: number) {
  const key = "session:" + id
  const value = JSON.stringify(data)
  await redis.set(key, value, { EX: ttl })
}

export async function deleteCache(id: string) {
  const key = "session:" + id
  return redis.del(key)
}`,
 'routes.ts':`import { requireAuth } from "./middleware"
import { getProfile } from "./profile"

export function registerRoutes(app) {
  app.get("/profile", requireAuth, getProfile)
}`,
'profile.ts':`import { validateSession } from "./session"

export async function getProfile(req, res) {
  const id = req.userId ?? await validateSession(req.cookies.sid)
  if (!id) return res.sendStatus(401)
  return res.json({ id })
}`,
'middleware.ts':`import { validateSession } from "./session"

export async function requireAuth(req, res, next) {
  const id = req.cookies.sid
  const userId = id && await validateSession(id)
  if (!userId) return res.sendStatus(401)
  req.userId = userId
  return next()
}`}
const notes=new Map(Object.entries({
 registerRoutes:['Protect the profile route with session middleware.','The guard is visible at registration.','Other routes must opt in separately.'],
 getProfile:['Return the profile ID after checking authentication.','Reuse the user ID when available.','Direct calls can trigger a second session lookup.'],
 createSession:['Create a session and cache it for one hour.','One lifetime controls the record and cache expiration.','The timestamp uses milliseconds while Redis expects seconds.','const ttl = 3600','const ttl = 1800'],
 validateSession:['Reject missing or expired sessions before returning a user ID.','Early returns keep the success path short.','A cache read or deletion can throw before a result reaches the caller.','if (!session) return null','if (session === null) return null'],
 revokeSession:['Remove the session and report whether it existed.','The caller can tell if a key was removed.','A repeated revocation returns false.'],
 readCache:['Decode a cached session or return null for a missing key.','Missing records skip JSON parsing.','The type assertion does not validate the decoded object.'],
 writeCache:['Store the session and set its expiry in one command.','One write includes the expiration.','The caller must supply a lifetime in seconds.'],
 deleteCache:['Delete one session key from Redis.','The namespace isolates session records.','Key formatting is repeated across functions.'],
 requireAuth:['Allow the request through only when a user ID is available.','Requests without a cookie skip the lookup.','A failed lookup can bypass the explicit 401 response.']
}))
let file='session.ts',level=3,view,context=null
const saved=new Map(),original=new Map()
const flash=(message,warn=false)=>{$('#notice').textContent=message;$('#notice').dataset.warn=String(warn)}
const style=HighlightStyle.define([
 {tag:tags.keyword,color:'var(--kw)'},{tag:[tags.function(tags.variableName),tags.function(tags.propertyName)],color:'var(--accent)'},
 {tag:[tags.typeName,tags.className],color:'var(--type)'},{tag:tags.string,color:'var(--string)'},
 {tag:[tags.number,tags.bool,tags.null],color:'var(--num)'},{tag:tags.comment,color:'var(--dim)',fontStyle:'italic'}])

function blocks(state){
 const list=[]
 syntaxTree(state).iterate({enter(n){
   if(n.name!=='FunctionDeclaration')return
   const body=n.node.getChild('Block'),label=n.node.getChild('VariableDefinition')
   if(!body||!label||state.sliceDoc(body.to-1,body.to)!=='}')return
   const first=state.doc.lineAt(body.from),last=state.doc.lineAt(body.to)
   if(first.number===last.number)return
   const from=state.doc.lineAt(n.from).from,name=state.sliceDoc(label.from,label.to)
   list.push({from,to:n.to,name,first,last,body:body.from+1,source:state.sliceDoc(from,n.to)})
   return false
 }})
 return list
}
function note(b){return original.get(b.name)===b.source?notes.get(b.name):null}
function active(){
 const items=blocks(view.state),pos=view.state.selection.main.head
 return items.find(b=>b.from===context)||items.filter(b=>b.from<=pos).at(-1)||items[0]
}
const refresh=StateEffect.define()
const folds=state=>{const a=[];for(let i=foldedRanges(state).iter();i.value;i.next())a.push({from:i.from,to:i.to});return a}
function reveal(b){
 const effects=folds(view.state).filter(r=>r.to>b.from&&r.from<b.to).map(r=>unfoldEffect.of(r))
 view.dispatch({effects,selection:{anchor:b.body},scrollIntoView:true})
 view.focus()
}
class Summary extends WidgetType{
 constructor(block){super();this.b=block}
 eq(other){return this.b.from===other.b.from&&this.b.source===other.b.source}
 toDOM(){
  const b=this.b,box=document.createElement('div')
  box.className='summary'
  const button=(title,cls,text,action)=>{
   const node=document.createElement('button')
   node.title=title;node.setAttribute('aria-label',title);node.className=cls;node.textContent=text
   node.onclick=action;box.append(node)
  }
  button('Open '+b.name,'sentence',note(b)?.[0]||'Show source · No current explanation',()=>reveal(b))
  button('Inspect '+b.name,'inspect','···',()=>inspect(b))
  return box
 }
}
function hints(state){
 if(level===1||level===4||prefs.placement!=='Inline')return Decoration.none
 return Decoration.set(blocks(state).map(b=>Decoration.widget({widget:new Summary(b),block:true,side:-1}).range(b.from)))
}
const annotations=StateField.define({
 create:()=>Decoration.none,
 update:(value,tr)=>tr.docChanged||tr.effects.some(e=>e.is(refresh))?hints(tr.state):value,
 provide:f=>EditorView.decorations.from(f)
})
const guard=EditorState.transactionFilter.of(tr=>{
 if(!tr.docChanged)return tr
 const hit=[]
 for(const r of folds(tr.startState)){
  let overlap=false
  tr.changes.iterChangedRanges((a,b)=>{if(a<r.to&&b>r.from)overlap=true})
  if(overlap)hit.push(unfoldEffect.of(r))
 }
 if(!hit.length)return tr
 flash('Hidden lines revealed. Review the selection and repeat to edit.',true)
 return {effects:hit,annotations:Transaction.addToHistory.of(false)}
})
function density(n){
 level=n
 const s=view.state,effects=folds(s).map(r=>unfoldEffect.of(r))
 for(const b of blocks(s)){
  if(n===4)continue
  let from=b.body,to=b.to-1
  if(n===3){
   const first=b.first.number+Number(prefs.lines)
   if(first>=b.last.number-2)continue
   from=s.doc.line(first).to
   to=s.doc.line(b.last.number-2).to
  }
  if(to>from)effects.push(foldEffect.of({from,to}))
 }
 effects.push(refresh.of())
 view.dispatch({effects})
 Array.from($('#levels').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i+1===level)))
 if(prefs.placement==='Margin'&&n!==4)inspect(active())
 else closePanel()
}
function status(){
 const s=view.state,pos=s.selection.main.head,line=s.doc.lineAt(pos)
 $('#position').textContent=line.number+' : '+(pos-line.from+1)
 $('#undo').disabled=!undoDepth(s);$('#redo').disabled=!redoDepth(s)
 $('#dirty').textContent=s.doc.toString()===files[file]?'':'●'
}
function newState(doc){
 const state=EditorState.create({doc,extensions:[
  javascript({typescript:true}),history(),lineNumbers(),bracketMatching(),highlightActiveLine(),
  EditorState.allowMultipleSelections.of(true),syntaxHighlighting(style),
  codeFolding({
   preparePlaceholder:(s,r)=>s.doc.lineAt(r.to).number-s.doc.lineAt(r.from).number,
   placeholderDOM:(v,onclick,n)=>{
    const button=document.createElement('button');button.className='more';button.textContent='··· '+n+(n===1?' line':' lines')
    button.title='Reveal folded code';button.onclick=onclick;return button
   }
  }),foldGutter(),guard,annotations,
  keymap.of([...defaultKeymap,...historyKeymap,...foldKeymap,...searchKeymap,indentWithTab]),
  EditorView.contentAttributes.of({'aria-label':'TypeScript sample',spellcheck:'false'}),
  EditorView.updateListener.of(u=>{
   if(!view)return
   if(u.docChanged||u.selectionSet){
    context=null;status()
    if(u.docChanged)flash('In-memory changes · Export to keep a copy')
    if(!$('aside').hidden)inspect(active())
   }
  })
 ]})
 for(const b of blocks(state))original.set(b.name,b.source)
 return state
}
function closePanel(){$('aside').hidden=true;context=null;$('#explain').setAttribute('aria-pressed','false')}
function inspect(b){
 if(!b){closePanel();flash('Place the cursor in a named function.',true);return}
 context=b.from
 const a=$('aside'),data=note(b)
 a.hidden=false;$('#explain').setAttribute('aria-pressed','true')
 a.innerHTML='<div class="title"><small>Sample insight</small><button id="collapse">Close</button></div><h2></h2><p></p><div class="actions"><button id="open">Edit source</button><button id="suggest">Suggest edit</button></div><section></section><details><summary>Source preview</summary><pre></pre></details>'
 a.querySelector('h2').textContent=b.name
 a.querySelector('p').textContent=data?.[0]||'No explanation for this version. Sample insights only apply to the original implementation.'
 a.querySelector('pre').textContent=b.source
 $('#collapse').onclick=closePanel
 $('#open').onclick=()=>{closePanel();reveal(b)}
 if(data)a.querySelector('section').innerHTML='<hr><b>Strength</b><p>'+data[1]+'</p><b>Trade-off</b><p>'+data[2]+'</p>'
 $('#suggest').hidden=!data?.[3]
 $('#suggest').onclick=()=>{
   const start=b.from+b.source.indexOf(data[3])
   a.querySelector('section').innerHTML='<hr><b>Simulated suggestion</b><pre></pre><div class="actions"><button id="apply">Apply change</button><button id="discard">Dismiss</button></div><hr>'
   a.querySelector('section pre').textContent='− '+data[3]+'\n+ '+data[4]
   $('#discard').onclick=()=>inspect(b)
   $('#apply').onclick=()=>{
    if(view.state.sliceDoc(b.from,b.to)!==b.source)return
    reveal(b)
    view.dispatch({changes:{from:start,to:start+data[3].length,insert:data[4]},userEvent:'input'})
   }
 }
}
function settings(){
 document.documentElement.dataset.theme=prefs.theme
 document.documentElement.style.setProperty('--code',prefs.size+'px')
 for(const [k,v] of Object.entries(prefs))$('#'+k).value=v
 $('output').textContent=prefs.size+'px'
 try{localStorage.glimpseEditor=JSON.stringify(prefs)}catch{}
 view.requestMeasure()
}
for(const [name,doc] of Object.entries(files)){
 $('#file').add(new Option(name,name))
 saved.set(name,newState(doc))
}
view=new EditorView({state:saved.get(file),parent:$('#editor')})
$('#file').onchange=e=>{
 saved.set(file,view.state);file=e.target.value;context=null
 view.setState(saved.get(file));density(level);status();flash('Editable demo · Changes stay in this tab')
}
$('#previous').onclick=()=>move(-1)
$('#next').onclick=()=>move(1)
function move(delta){
 const a=blocks(view.state),current=active()
 if(!current)return
 const i=a.findIndex(b=>b.from===current.from)
 view.dispatch({selection:{anchor:a[(i+delta+a.length)%a.length].from},scrollIntoView:true})
 view.focus()
}
$('#undo').onclick=()=>{undo(view);view.focus()}
$('#redo').onclick=()=>{redo(view);view.focus()}
$('#search').onclick=()=>{density(4);openSearchPanel(view)}
$('#settings').onclick=()=>$('#prefs').showModal()
const frame=$('#graph iframe'),trail=[]
const links=[
 ['registerRoutes','requireAuth','validateSession','getProfile','requireAuth'],
 ['requireAuth','getProfile','validateSession','readCache','revokeSession']
]
function switchTo(name){
 if(name!==file){$('#file').value=name;$('#file').onchange({target:$('#file')})}
}
function jump(symbol){
 const name=Object.keys(files).find(k=>files[k].includes('function '+symbol+'('))
 const target=blocks(name===file?view.state:saved.get(name)).find(b=>b.name===symbol)
 if(!target){flash('The sample function has moved or was renamed.',true);return}
 trail.push({file,pos:view.state.selection.main.head,level})
 $('#back').hidden=false
 switchTo(name);reveal(target)
}
$('#back').onclick=()=>{
 const entry=trail.pop()
 switchTo(entry.file);density(entry.level)
 view.dispatch({selection:{anchor:Math.min(entry.pos,view.state.doc.length)},scrollIntoView:true})
 $('#back').hidden=!trail.length;view.focus()
}
frame.onload=()=>{
 const doc=frame.contentDocument
 if(!doc?.querySelector('#info'))return
 new MutationObserver(()=>{
   const panel=doc.querySelector('#info')
   const i=Array.from(doc.querySelectorAll('nav button')).findIndex(b=>b.getAttribute('aria-pressed')==='true')
   const node=doc.querySelector('.node.picked')
   const symbol=links[i]?.[node?.dataset.id]
   if(!symbol||panel.hidden||panel.querySelector('.open-source'))return
   const button=doc.createElement('button')
   button.className='open-source';button.textContent='Open '+symbol
   button.onclick=()=>{$('#graph').close();jump(symbol)}
   panel.querySelector('.row').insertBefore(button,panel.querySelector('#close'))
 }).observe(doc.querySelector('#info'),{childList:true})
}
frame.srcdoc=diagramPage
$('#flow').onclick=()=>$('#graph').showModal()
$('#explain').onclick=()=>$('aside').hidden?inspect(active()):closePanel()
document.querySelectorAll('[data-dismiss]').forEach(b=>b.onclick=()=>b.closest('dialog').close())
$('#prefs').oninput=e=>{
 prefs[e.target.id]=e.target.value;settings()
 if(['placement','lines'].includes(e.target.id))density(level)
}
$('#reset').onclick=()=>{prefs={...defaults};settings();density(level)}
$('#download').onclick=()=>{
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([view.state.doc.toString()],{type:'text/plain'}))
 link.download=file;link.click();view.focus();setTimeout(()=>URL.revokeObjectURL(link.href),2000)
}
Array.from($('#levels').children).forEach((b,i)=>b.onclick=()=>density(i+1))
document.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]'))return
 if(e.altKey&&/^Digit[1-4]$/.test(e.code)){e.preventDefault();density(+e.code.at(-1))}
 if(e.key==='Escape')closePanel()
})
settings();density(3);status()
