// Eén tekstveld in Firestore. Gewone tekst blijft ongewijzigd leesbaar.
// Opmaak bestaat uit tekst, drie stijlbits en een lettergrootte in punten.
const prefix='\u001eBB1:';
const punten=[10,11,12,13,14,15,16,18,20,22,24];
const stijlen=['bold','italic','underline'];
export function stukken(tekst) {
  if(tekst.startsWith(prefix)) {
    try {
      const delen=JSON.parse(tekst.slice(prefix.length));
      if(Array.isArray(delen)&&delen.every(d=>Array.isArray(d)&&typeof d[0]==='string'&&
        Number.isInteger(d[1])&&d[1]>=0&&d[1]<8&&punten.includes(d[2]))) return delen;
    } catch { /* Onbekende invoer als gewone tekst tonen. */ }
  }
  return [[tekst,0,14]];
}

export function leesweergave(element,tekst) {
  element.replaceChildren(...stukken(tekst).map(([inhoud,stijl,pt])=>{
    const span=document.createElement('span');
    span.textContent=inhoud;
    span.style.fontSize=pt/14+'em';
    if(stijl&1) span.style.fontWeight='bold';
    if(stijl&2) span.style.fontStyle='italic';
    if(stijl&4) span.style.textDecoration='underline';
    return span;
  }));
}

export function startEditor(bijWijziging) {
  const $=id=>document.getElementById(id);
  const grootte=Quill.import('attributors/class/size');
  grootte.whitelist=punten.map(String);
  Quill.register(grootte,true);
  const css=document.createElement('style');
  css.textContent=punten.map(pt=>'#tekst .ql-size-'+pt+'{font-size:'+(pt/14)+'em}').join('');
  document.head.append(css);
  const editor=new Quill('#tekst',{formats:[...stijlen,'size'],readOnly:true,
    modules:{toolbar:false,history:{userOnly:true}},placeholder:'Typ hier je tekst voor dit kind…'});
  editor.root.setAttribute('aria-label','Babbelbox');
  editor.root.setAttribute('role','textbox');
  editor.root.setAttribute('aria-multiline','true');
  const knoppen=[...$('opmaak').querySelectorAll('[data-stijl]')];
  let selectie={index:0,length:0};
  function toonStijl() {
    const opties=editor.getFormat(selectie);
    knoppen.forEach(b=>b.setAttribute('aria-pressed',!!opties[b.dataset.stijl]));
    $('grootte').value=Array.isArray(opties.size)?'':opties.size||'14';
  }
  editor.on('selection-change',s=>{if(s){selectie=s;toonStijl();}});
  editor.on('text-change',(_,oud,bron)=>{if(bron==='user') bijWijziging();});
  function herstel(){
    editor.setSelection(selectie,'silent');
    editor.focus({preventScroll:true});
  }
  for(const knop of knoppen) {
    knop.onmousedown=e=>e.preventDefault();
    knop.onclick=()=>{
      herstel();
      const stijl=knop.dataset.stijl;
      editor.format(stijl,!editor.getFormat()[stijl],'user');
      toonStijl();
    };
  }
  for(const pt of punten) $('grootte').add(new Option(pt+' pt',pt,false,pt===14));
  $('grootte').onchange=()=>{
    const pt=$('grootte').value;
    herstel();
    editor.format('size',pt==='14'?false:pt,'user');
    toonStijl();
  };
  $('wisStijl').onmousedown=e=>e.preventDefault();
  $('wisStijl').onclick=()=>{
    herstel();
    if(selectie.length) editor.removeFormat(selectie.index,selectie.length,'user');
    else for(const naam of [...stijlen,'size']) editor.format(naam,false,'user');
    toonStijl();
  };
  return {
    laad(tekst,schrijf) {
      $('opmaak').hidden=!schrijf;
      editor.enable(schrijf);
      const ops=stukken(tekst).map(([insert,stijl,pt])=>{
        const attributes={};
        stijlen.forEach((s,i)=>{if(stijl&(1<<i))attributes[s]=true;});
        if(pt!==14) attributes.size=String(pt);
        return {insert,attributes};
      });
      editor.setContents([...ops,{insert:'\n'}],'silent');
      editor.history.clear();
      selectie={index:0,length:0};
      toonStijl();
    },
    waarde() {
      const delen=editor.getContents(0,editor.getLength()-1).ops.map(({insert,attributes:a={}})=>
        [insert,(a.bold?1:0)+(a.italic?2:0)+(a.underline?4:0),Number(a.size||14)]);
      const tekst=delen.map(d=>d[0]).join('');
      return delen.some(d=>d[1]||d[2]!==14)||tekst.startsWith(prefix)?prefix+JSON.stringify(delen):tekst;
    }
  };
}
