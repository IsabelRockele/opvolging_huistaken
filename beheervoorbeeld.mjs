const namen = {secretariaat:'secretariaat',directie:'directie',zorgcoordinator:'zorgcoördinator'};

// Een voorbeeld wijzigt de weergave, nooit de rol bij Firebase.
export function voorbeeldRol(user) {
  const params = new URLSearchParams(location.search);
  const gekozen = user && sessionStorage.getItem('lindeGekozenRol_'+user.uid);
  if (params.has('voorbeeld') && (!Object.hasOwn(namen,gekozen) || gekozen!==params.get('voorbeeld'))) {
    return 'ongeldig';
  }
  return Object.hasOwn(namen,gekozen) ? gekozen : null;
}

export function toonVoorbeeld(rol) {
  if (!Object.hasOwn(namen,rol)) throw Error('Onbekende voorbeeldrol');
  const balk=document.createElement('aside');
  balk.id='simulatie';
  balk.setAttribute('aria-label','Simulatie');
  const stijl=document.createElement('style');
  stijl.textContent=`
    #simulatie{position:sticky;top:0;z-index:90;background:#fff2c9;color:#513708;
      border-bottom:2px solid #deb452;display:flex;align-items:center;justify-content:center;
      padding:10px 14px;gap:8px 24px;flex-wrap:wrap;font:16px/1.35 system-ui}
    #simulatie a{width:auto;margin:0;color:#fff;background:#624107;padding:9px 14px;border-radius:9px;
      text-decoration:none;font-weight:bold}
    #simulatie~main #leerlingroutes [aria-disabled=true]{cursor:default}
    #simulatie~main :disabled{opacity:.55;cursor:not-allowed}
    #simulatie~main section{scroll-margin-top:100px}
    @media(max-width:600px){#simulatie{font-size:14px}#simulatie~main section{scroll-margin-top:160px}}`;
  document.head.append(stijl);
  const info=document.createElement('div'),titel=document.createElement('strong');
  titel.textContent='Simulatie · Je bekijkt Beheer als '+namen[rol];
  info.append(titel,document.createElement('br'),'Je kunt rondkijken. Opslaan, versturen en downloaden staan uit.');
  const terug=document.createElement('a');
  terug.href='index.html?beheerder=1';
  terug.textContent='Simulatie stoppen';
  balk.append(info,terug);
  document.body.prepend(balk);
  for(const a of document.querySelectorAll('a[href]')){
    const url=new URL(a.href);
    if(/\/(inspectiebeheer|beheer)\.html$/.test(url.pathname)){
      url.searchParams.set('voorbeeld',rol);a.href=url.href;
    }
  }
  // De leerlingenadministratie heeft geen eigen alleen-lezenmodus.
  for(const a of document.querySelectorAll('#leerlingroutes a')){
    a.removeAttribute('href');a.setAttribute('aria-disabled','true');a.style.opacity='.6';
    a.title='Buiten Beheer. Niet beschikbaar in de simulatie.';
  }
  for(const b of document.querySelectorAll('#stop,#plan,#download,#wijzig button,#form button,#kopieOnderwerp,#kopieTekst,#kopieermailonderwerp,#kopieermailtekst')){
    b.disabled=true;
  }
  document.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation()},true);
}
