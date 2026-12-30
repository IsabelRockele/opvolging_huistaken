export const fase='school';
export const firebaseConfig = {
  apiKey: "AIzaSyA7KxXMvZ4dzBQDut3CMyWUblLte2tFzoQ",
  authDomain: "huiswerkapp-a311e.firebaseapp.com",
  projectId: "huiswerkapp-a311e",
  storageBucket: "huiswerkapp-a311e.appspot.com",
  messagingSenderId: "797169941164",
  appId: "1:797169941164:web:511d9618079f1378d0fd09"
};

// Ook als het oorspronkelijke tabblad van het portaal naar een andere tool gaat.
if(typeof window!=='undefined' && window.location.pathname.startsWith('/opvolging_huistaken/')){
  window.addEventListener('load',async()=>{
    try{
      const verkoop=sessionStorage.getItem('schoolverkoopTabs');
      if(!verkoop&&!sessionStorage.getItem('zisaSchooldag'))return;
      const {getApps}=await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js');
      const app=getApps().find(a=>a.name==='[DEFAULT]'&&a.options.projectId===firebaseConfig.projectId);
      if(!app)return;
      const {getAuth}=await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js');
      const auth=getAuth(app);
      await auth.authStateReady();
      if(verkoop)(await import('./verkoop-tab.mjs')).hervatVerkoop(auth);
      if(auth.currentUser&&sessionStorage.getItem('zisaSchooldag'))(await import('./zisa-dag.mjs')).bewaakDag(auth);
    }catch{} // Een probleem bij Gratis mag de schooltool nooit blokkeren.
  },{once:true});
}
