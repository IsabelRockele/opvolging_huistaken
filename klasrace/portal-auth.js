window.klasraceAuth=(async()=>{
const {initializeApp,getApps}=await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js');
const {getAuth,onAuthStateChanged}=await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js');
const app=getApps()[0]||initializeApp((await import('../config.js')).firebaseConfig);
const auth=getAuth(app);
const firestore=await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js');
const {signInAnonymously}=await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js');
return new Promise(resolve=>{const stop=onAuthStateChanged(auth,()=>{stop();resolve({auth,db:firestore.getFirestore(app),f:{...firestore,signInAnonymously,where:(veld,...args)=>
      ['leerkracht_uids','leerkracht_emails'].includes(veld) && args[0]==='array-contains'
       ? window.schoolFilter(firestore.where,veld,...args) : firestore.where(veld,...args)}});});});
})();
