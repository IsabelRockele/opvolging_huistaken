const datum = new Intl.DateTimeFormat('nl-BE', {
  timeZone:'Europe/Brussels', day:'numeric', month:'long', year:'numeric',
  hour:'2-digit', minute:'2-digit',hourCycle:'h23'
});
export function voorbeeldmail(bezoek,nu=Date.now(),url=new URL('inspectie-aanmelden.html',globalThis.location?.href||'https://isabelrockele.github.io/opvolging_huistaken/').href){
  const begin=bezoek?.vanaf?.toMillis(), einde=bezoek?.tot?.toMillis();
  if(!bezoek?.actief || !Number.isFinite(begin) || !Number.isFinite(einde) || einde<=begin || einde<=nu) return null;
  return {
    onderwerp:'Tijdelijke toegang tot de schooltools van De Linde',
    tekst:`Beste inspecteur,

Voor uw bezoek aan basisschool De Linde hebben we tijdelijke leestoegang ingesteld. U kunt de gegevens raadplegen van ${datum.format(begin)} tot ${datum.format(einde)} (Belgische tijd).

U kunt al vóór uw fysieke bezoek aan de school beginnen met de voorbereiding. Zodra de toegangsperiode ingaat, kunnen wij u de link sturen. U ontvangt dan een aparte e-mail van noreply@huiswerkapp-a311e.firebaseapp.com met een persoonlijke aanmeldlink. Controleer ook uw ongewenste e-mail.

1. Open de link tijdens de toegangsperiode.
2. Vul het werkmailadres in waarop u de link ontving en meld u aan. U hebt geen wachtwoord nodig.
3. Kies de gewenste schooltool. U kunt de gegevens alleen lezen. Meld u na gebruik af.

Deel deze link met niemand. Is de link verlopen of al gebruikt? Antwoord op deze mail om tijdens de toegangsperiode een nieuwe link te vragen. Na de eindtijd vervalt uw toegang automatisch.

Met vriendelijke groeten

De directie
Basisschool De Linde`
  };
}

export function koppelVoorbeeldmail(el,leesBezoek){
  const sluit=()=>{el('mailvoorbeeld').hidden=true;el('mailtekst').value='';el('mailonderwerp').value='';el('kopiestatus').textContent=''};
  const open=async adres=>{
    sluit();
    const mail=voorbeeldmail(await leesBezoek(adres));
    if(!mail)throw Error('Kies een bewaard bezoek dat niet is ingetrokken of afgelopen.');
    el('mailadres').textContent=adres;
    el('mailtekst').value=mail.tekst;
    el('mailonderwerp').value=mail.onderwerp;
    el('mailvoorbeeld').hidden=false;
    el('mailvoorbeeld').scrollIntoView({block:'nearest'});
  };
  for(const id of ['mailonderwerp','mailtekst']){
    el('kopieer'+id).onclick=async()=>{
      const veld=el(id);
      try{
        await navigator.clipboard.writeText(veld.value);
        el('kopiestatus').textContent=(id==='mailtekst'?'Mailtekst':'Onderwerp')+' gekopieerd. Plak dit in je eigen e-mail met Ctrl + V.';
      }catch{
        veld.focus();veld.select();
        el('kopiestatus').textContent='De tekst is geselecteerd. Druk op Ctrl + C om te kopiëren.';
      }
    };
  }
  return {open,sluit};
}
