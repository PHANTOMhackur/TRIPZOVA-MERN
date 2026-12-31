import {Component} from 'react'

// A rendering fault on one screen must never leave a blank page. `where`
// changes on navigation, which clears the fault and lets the person continue.
export default class ErrorBoundary extends Component{
  state={failed:false,where:this.props.where}
  static getDerivedStateFromError(){return {failed:true}}
  static getDerivedStateFromProps(props,state){return props.where!==state.where?{failed:false,where:props.where}:null}
  componentDidCatch(error){console.error('Screen failed to render',error)}
  render(){
    if(!this.state.failed)return this.props.children
    return <main className="wrap" style={{padding:'64px 0',maxWidth:620}}><h1>This page did not load</h1>
      <p role="alert">Something went wrong while showing this screen. Your bookings are not affected.</p>
      <p style={{display:'flex',flexWrap:'wrap',gap:12,marginTop:20}}><button type="button" className="primary" onClick={()=>location.reload()}>Reload page</button><a href="/">Go to home</a></p></main>
  }
}
