// Alleen de ingelogde gebruiker kan de tweede factor van de eigen Firebase-sessie koppelen.
export function koppelProef({auth,user,multiFactor,TOTP,controleerAccount,signOut,toegelaten}){
  const el=id=>document.getElementById('proef'+id);
  const venster=el('venster'), code=el('code'), beeld=el('beeld');
  const meld=tekst=>{el('status').textContent=tekst};
  let geheim=null, bezig=false;

  function wis(){
    geheim=null;
    code.value='';
    el('sleutel').textContent='';
    beeld.removeAttribute('src');
    beeld.hidden=true;
    venster.querySelector('details').open=false;
    el('form').hidden=true;
    el('start').hidden=true;
    el('login').hidden=true;
  }
  window.addEventListener('pagehide',()=>{wis();venster.close()});
  venster.oncancel=e=>{if(bezig)e.preventDefault()};
  venster.onclose=wis;
  el('sluit').onclick=()=>venster.close();

  async function voerUit(taak){
    if(bezig)return;
    bezig=true;
    const knoppen=venster.querySelectorAll('button');
    for(const knop of knoppen)knop.disabled=true;
    try{
      await taak();
    }catch(fout){
      if(geheim && fout.code==='auth/invalid-verification-code'){
        meld('Die code klopt niet. Wacht op de volgende code bij DeLindeProef en probeer die.');
        code.focus();
      }else{
        wis();
        meld(fout.code==='auth/requires-recent-login'
          ? 'Meld je eerst opnieuw aan met je wachtwoord en open de proef opnieuw.'
          : 'De koppeling kon niet worden gecontroleerd. Meld je opnieuw aan en controleer de status in Beheer voordat je opnieuw scant.');
        el('login').hidden=false;
      }
    }finally{
      bezig=false;
      for(const knop of knoppen)knop.disabled=false;
    }
  }

  async function controle(){
    const status=await controleerAccount(auth,user,multiFactor);
    if(!await toegelaten())throw Error('Sessie gewijzigd');
    return status;
  }

  el('knop').onclick=()=>voerUit(async()=>{
    wis();
    venster.showModal();
    meld('Firebase controleert je account…');
    const status=await controle();
    meld(status.instellen?'Er is nog geen authenticator gekoppeld aan je schoolaccount.':status.tekst);
    el('start').hidden=!status.instellen;
    el('login').hidden=status.instellen;
  });

  el('qr').onclick=()=>voerUit(async()=>{
    el('start').hidden=true;
    meld('De koppeling wordt voorbereid…');
    const status=await controle();
    if(!status.instellen){
      meld(status.tekst);
      el('login').hidden=false;
      return;
    }
    const factor=multiFactor(user);
    geheim=await TOTP.generateSecret(await factor.getSession());
    el('sleutel').textContent=geheim.secretKey;
    if(typeof window.qrcode==='function'){
      const qr=window.qrcode(0,'M');
      qr.addData(geheim.generateQrCodeUrl('DeLindeProef','Schooltools'));
      qr.make();
      beeld.src=qr.createDataURL(7,28);
      beeld.hidden=false;
    }
    meld('Houd de QR-code en sleutel privé. Maak geen schermafbeelding.');
    el('form').hidden=false;
  });

  el('form').onsubmit=e=>{
    e.preventDefault();
    if(!geheim||bezig)return;
    const cijfers=code.value;
    code.value='';
    voerUit(async()=>{
      meld('Firebase controleert de code…');
      if(!await toegelaten())throw Error('Geen toegang');
      const factor=multiFactor(user);
      if(factor.enrolledFactors.length)throw Error('Tweede stap al ingesteld');
      await factor.enroll(TOTP.assertionForEnrollment(geheim,cijfers),'Schooltools De Linde');
      wis();
      await user.reload();
      if(auth.currentUser!==user || !multiFactor(user).enrolledFactors.some(f=>f.factorId==='totp')){
        throw Error('Koppeling niet bevestigd');
      }
      meld('Firebase bevestigt de koppeling. Meld je nu af en opnieuw aan. Vul bij het inloggen een nieuwe code in en controleer daarna hier de status. Een eventuele link om de koppeling ongedaan te maken hoef je niet te openen.');
      el('login').hidden=false;
    });
  };
  el('login').onclick=()=>voerUit(async()=>{
    wis();
    await signOut(auth);
    location.replace('aanmelden.html');
  });
  el('knop').hidden=false;
}
