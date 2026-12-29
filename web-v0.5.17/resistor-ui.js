import {decodeResistor,calculateResistors,formatResistance,parseNumber} from './resistors.js';
const button=document.createElement('button');
button.type='button';button.id='resistor-calculator';button.textContent='Calculadora';button.title='Calculadora de resistores SMD, divisor e feedback';
document.querySelector('header').append(button);
const dialog=document.createElement('dialog');dialog.id='resistor-dialog';dialog.setAttribute('aria-labelledby','resistor-title');
dialog.innerHTML=`<div class="row"><h2 id="resistor-title">Calculadora de resistores</h2><button type="button" data-close>Fechar</button></div>
<div class="row" role="group" aria-label="Tipo de cálculo"><button type="button" data-mode="smd" aria-pressed="true">SMD</button><button type="button" data-mode="divider" aria-pressed="false">Divisor</button><button type="button" data-mode="feedback" aria-pressed="false">Feedback</button></div>
<div data-smd><label>Código impresso <input id="resistor-code" autocomplete="off" placeholder="75B, 1004, 4R7"></label></div>
<div data-voltage hidden><label><span data-voltage-label>Tensão de entrada (V)</span> <input id="resistor-v" inputmode="decimal" value="5"></label>
<div class="row"><label>R1 superior <input id="resistor-r1" inputmode="decimal" value="7,5"></label><select aria-label="Unidade R1" id="resistor-u1"><option value="1">Ω</option><option value="1000" selected>kΩ</option><option value="1000000">MΩ</option></select></div>
<div class="row"><label>R2 inferior <input id="resistor-r2" inputmode="decimal" value="1"></label><select aria-label="Unidade R2" id="resistor-u2"><option value="1">Ω</option><option value="1000" selected>kΩ</option><option value="1000000">MΩ</option></select></div></div>
<output id="resistor-result" aria-live="polite">—</output><p data-explanation class="muted"></p>`;
document.body.append(dialog);
const $=id=>dialog.querySelector('#'+id),q=s=>dialog.querySelector(s);
let mode='smd',voltages={divider:'5',feedback:'0,8'};
function render(){
 if(mode==='smd'){
  const decoded=decodeResistor($('resistor-code').value);
  $('resistor-result').textContent=decoded?formatResistance(decoded.ohms):$('resistor-code').value.trim()?'Código inválido':'—';
  q('[data-explanation]').textContent=decoded?decoded.format+' · valor nominal, confirme no componente.':'Digite a marcação do resistor.';
 }else{
  const value=(id,unit)=>{const s=$(id).value.trim();return s?String(parseNumber(s)*Number($(unit).value)):'';};
  const volts=calculateResistors(mode,$('resistor-v').value,value('resistor-r1','resistor-u1'),value('resistor-r2','resistor-u2'));
  $('resistor-result').textContent=volts===null?'Valores inválidos':volts.toLocaleString('pt-BR',{maximumSignificantDigits:8})+' V';
  q('[data-explanation]').textContent=mode==='divider'?'Divisor ideal sem carga: R1 entre entrada e saída; R2 entre saída e GND.':'Regulador com divisor convencional: R1 entre VOUT e FB; R2 entre FB e GND. Use Vref do datasheet.';
 }
}
for(const b of dialog.querySelectorAll('[data-mode]'))b.onclick=()=>{
 if(mode!=='smd')voltages[mode]=$('resistor-v').value;
 mode=b.dataset.mode;
 for(const other of dialog.querySelectorAll('[data-mode]'))other.setAttribute('aria-pressed',String(other===b));
 q('[data-smd]').hidden=mode!=='smd';q('[data-voltage]').hidden=mode==='smd';
 if(mode!=='smd'){$('resistor-v').value=voltages[mode];q('[data-voltage-label]').textContent=mode==='feedback'?'Tensão de referência FB (V)':'Tensão de entrada (V)';}
 render();$(mode==='smd'?'resistor-code':'resistor-v').focus();
};
dialog.addEventListener('input',render);dialog.addEventListener('change',render);
q('[data-close]').onclick=()=>dialog.close();
button.onclick=()=>{render();dialog.showModal();$(mode==='smd'?'resistor-code':'resistor-v').focus();};
