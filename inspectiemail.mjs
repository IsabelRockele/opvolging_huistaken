import {namen} from './inspectie-keuze.mjs';
const datum = new Intl.DateTimeFormat('nl-BE', {
  timeZone:'Europe/Brussels', day:'numeric', month:'long', year:'numeric',
  hour:'2-digit', minute:'2-digit',hourCycle:'h23'
});
export function voorbeeldmail(bezoek,nu=Date.now(),url=new URL('inspectie-aanmelden.html',globalThis.location?.href||'https://isabelrockele.github.io/opvolging_huistaken/').href){
  const begin=bezoek?.vanaf?.toMillis(), einde=bezoek?.tot?.toMillis();
  if(!namen(bezoek)||!bezoek?.actief || !Number.isFinite(begin) || !Number.isFinite(einde) || einde<=begin || einde<=nu) return null;
  return {
    onderwerp:'Tijdelijke toegang tot de schooltools van De Linde',
    tekst:`Beste inspecteur,

Voor uw bezoek aan basisschool De Linde hebben we tijdelijke leestoegang ingesteld. U kunt de gegevens raadplegen van ${datum.format(begin)} tot ${datum.format(einde)} (Belgische tijd).

U krijgt leestoegang tot ${namen(bezoek)}.

U kunt de schooltools al vóór uw fysieke bezoek raadplegen zodra de afgesproken toegangsperiode ingaat. U kunt de gegevens alleen lezen.

De eerste keer
1. Open de persoonlijke uitnodiging die u apart ontvangt van noreply@huiswerkapp-a311e.firebaseapp.com. Kijk ook bij ongewenste e-mail.
2. Klik op de link en vul het werkmailadres in waarop u de uitnodiging ontving.
3. Kies zelf een wachtwoord van minstens 12 tekens, herhaal het en klik op ‘Bewaren en verdergaan’.

Bij elk volgend bezoek
Bewaar deze vaste aanmeldpagina bij uw favorieten.
${url}
Meld u daar aan met uw werkmailadres en wachtwoord. U hebt geen nieuwe uitnodiging nodig. Via ‘Wachtwoord vergeten?’ kunt u zelf een nieuw wachtwoord kiezen.

Deel uw uitnodiging en wachtwoord met niemand. Is de uitnodiging verlopen voordat u een wachtwoord kon kiezen? Neem dan contact op met de school. Meld u na gebruik af. Op de afgesproken eindtijd stopt uw toegang automatisch.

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
