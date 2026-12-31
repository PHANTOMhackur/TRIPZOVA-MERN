import {Link} from 'react-router-dom'

export function LogoMark({size=36,title}){return <img className="tz-logo-mark" width={size} height={size} src="/logo-mark.svg" alt={title||""}/>}
export function LogoWordmark({onDark=false}){
  return <span className="tz-logo-word" aria-hidden="true">
    <span className={onDark?'tz-logo-word-light':undefined}>TRIP</span><span className={onDark?"tz-logo-word-mint":"tz-logo-word-accent"}>ZOVA</span>
  </span>
}

/** Full lockup used in header, footer and auth screens. */
export default function Logo({onDark=false,markOnly=false,size=36,className=''}){
  return <Link className={'brand tz-logo '+className} to="/" aria-label="Tripzova home">
    <LogoMark size={size}/>
    {!markOnly&&<LogoWordmark onDark={onDark}/>}
  </Link>
}
