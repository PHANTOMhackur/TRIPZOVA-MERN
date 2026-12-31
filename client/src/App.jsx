const Admin=lazy(()=>import('./Admin'));
const Operations=lazy(()=>import('./Operations'));
import {lazy,Suspense} from 'react';
import Customer from './customer/Customer';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import {LogoMark} from './components/Logo.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<div role="status" aria-busy="true" style={{fontFamily:"'Inter Variable',Inter,system-ui,sans-serif",color:'#172033',background:'#F6F9F8',minHeight:'100dvh',display:'grid',placeItems:'center',padding:24}}><span style={{display:'grid',justifyItems:'center',gap:12}}><LogoMark size={52}/><span style={{fontSize:12,fontWeight:700,letterSpacing:'.15em'}}>TRIPZOVA</span><span style={{color:'#596273'}}>Loading…</span></span></div>}><Routes><Route path="/admin/*" element={<ProtectedRoute roles={["admin"]}><Admin/></ProtectedRoute>}/>
        <Route path="/partner/*" element={<Operations/>}/>
<Route path="/driver/*" element={<Operations/>}/>
<Route path="*" element={<Customer />} />
      </Routes></Suspense>
    </BrowserRouter>
  );
}
