// A short note when something new needs an answer, with a link to it.
import {useEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {Bell,X} from 'lucide-react'

export default function LiveNews({areas,news}){
  const last=useRef(null),[note,show]=useState(null)
  const total=Object.keys(news).reduce((n,k)=>n+(areas[k]?.wait||0),0)
  useEffect(()=>{
    const now=Object.fromEntries(Object.keys(news).filter(k=>areas[k]).map(k=>[k,areas[k].wait]))
    const fresh=last.current&&Object.keys(now).filter(k=>k in last.current&&now[k]>last.current[k])
    if(fresh?.length)show({...news[fresh[0]],at:Date.now()})
    if(Object.keys(now).length)last.current=now
  },[areas,news])
  useEffect(()=>{if(!note)return;const t=setTimeout(()=>show(null),12000);return()=>clearTimeout(t)},[note])
  // The browser tab shows how many are waiting, also from another tab.
  useEffect(()=>{document.title=(total?'('+total+') ':'')+document.title.replace(/^\(\d+\) /,'')})
  return <div className="live-news" role="status" aria-live="polite">{note&&<div className="live-note" key={note.at}><Bell size={18} aria-hidden="true"/><Link to={note.to} onClick={()=>show(null)}>{note.text}</Link>
    <button type="button" className="icon" aria-label="Close this note" onClick={()=>show(null)}><X size={16} aria-hidden="true"/></button></div>}</div>
}
