// Dezelfde grenzen gelden in firestore.rules, ook bij rechtstreeks geopende tools.
export const proefMail='isabel.rockele@bsdelinde.net';
export const proefAccount=t=>t?.email?.toLowerCase()===proefMail;
export function proefEinde(t){
  if(!proefAccount(t)||t.firebase?.sign_in_second_factor!=='totp')return Infinity;
  return Number.isSafeInteger(t.auth_time)&&t.auth_time>0?(t.auth_time+604800)*1000:0;
}
export function schoolcode(t,nu=Date.now()){
  if(t.firebase?.sign_in_provider!=='password'||t.email_verified!==true)return null;
  if(t.firebase.sign_in_second_factor==='totp')return nu<proefEinde(t)?'code':null;
  const vanaf=t.schoolHerstelVanaf;
  if(Number.isSafeInteger(vanaf)&&vanaf>0&&t.auth_time>=vanaf&&nu>=vanaf*1000&&nu<(vanaf+3600)*1000)return 'herstel';
  return null;
}

export function bewaakHerstel(t){
  if(schoolcode(t)!=='herstel')return;
  const einde=(t.schoolHerstelVanaf+3600)*1000;
  const balk=document.createElement('aside');
  balk.style.cssText='padding:14px;text-align:center;background:#fff3cb;color:#453918';
  balk.textContent='Tijdelijke toegang tot '+new Date(einde).toLocaleTimeString('nl-BE')+'. ';
  const link=document.createElement('a');
  link.href='aanmelden.html?koppelen=1';
  link.textContent='Authenticator nu koppelen';
  link.style.display='inline';
  balk.append(link);
  document.body.prepend(balk);
  const verval=()=>{if(Date.now()>=einde)location.replace('aanmelden.html')};
  window.addEventListener('pageshow',verval);
  setTimeout(verval,Math.max(0,einde-Date.now()+100));
}
