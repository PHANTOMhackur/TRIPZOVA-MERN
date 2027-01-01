import {createContext,useContext,useEffect,useState} from 'react'
import {get,submit,clearJourney} from '../customer/api'
import {forgetDevice} from '../customer/push'
import {clearActorState} from '../utils/auth'
const AuthContext=createContext(null)
export function AuthProvider({children}){
  const [user,setUser]=useState(null),[checkingSession,checking]=useState(true)
  function accept(user){
    localStorage.setItem('tripzovaToken','cookie')
    if(sessionStorage.getItem('tz.actor')&&sessionStorage.getItem('tz.actor')!==user.id)clearJourney()
    sessionStorage.setItem('tz.actor',user.id)
    localStorage.removeItem('tripzovaUser')
    localStorage.setItem('tz.current',user.id)
    setUser(user)
  }
  // B6: logout, 401 (session-ended) and storage sync share one clearing path.
  function end(){clearActorState();setUser(null)}
  async function logout(){try{await forgetDevice();await submit('/auth/logout')}finally{end()}}
  async function refreshAuth(){
    try{const data=await get('/me');accept(data.user);return data.user}
    catch(e){if(e.response?.status===401)end()}
    finally{checking(false)}
  }
  useEffect(()=>{
    window.addEventListener('session-ended',end)
    function sync(e){
      if(e.key!=='tz.current'||e.newValue===sessionStorage.getItem('tz.actor'))return
      if(!e.newValue){end();return}
      // Another tab signed in as a different actor: drop this tab's journey
      // state but preserve the new actor's marker/current, then reload.
      clearJourney();setUser(null);location.replace('/')
    }
    window.addEventListener('storage',sync)
    refreshAuth()
    return ()=>{window.removeEventListener('storage',sync);window.removeEventListener('session-ended',end)}
  },[])
  return <AuthContext.Provider value={{token:user?'cookie':null,user,checkingSession,refreshAuth,logout,accept}}>{children}</AuthContext.Provider>
}
export const useAuth=()=>useContext(AuthContext)
