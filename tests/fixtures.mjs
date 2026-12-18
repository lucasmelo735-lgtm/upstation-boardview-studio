export const syntheticBoard = Buffer.from(
  '<<format.asc>>\r\n0 0\r\n1 0\r\n1 1\r\n0 1\r\n<<pins.asc>>\r\nPart R1 (T)\r\n1 A 0.2 0.3 1 VCC 1\r\n2 B 0.3 0.3 1 GND 2\r\n',
);

export function syntheticPdf(title='R1 VCC GND') {
  const stream = 'BT /F1 20 Tf 25 110 Td ('+title.replace(/[()\\]/g,'\\$&')+') Tj 0 -40 Td (R1) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 250 160] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += 'xref\n0 6\n0000000000 65535 f \n';
  for (const offset of offsets) pdf += String(offset).padStart(10, '0') + ' 00000 n \n';
  return Buffer.from(pdf + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
}


export const syntheticNetBoard = Buffer.from(
  '<<format.asc>>\r\n0 0\r\n1 0\r\n1 1\r\n0 1\r\n<<pins.asc>>\r\nPart UE1 (T)\r\n27 A 0.2 0.3 1 PWM_FAN2 1\r\n28 B 0.3 0.3 1 ADJACENT 2\r\nPart RF5 (T)\r\n2 A 0.65 0.65 1 PWM_FAN2 1\r\nPart JFAN1 (B)\r\n3 A 0.8 0.2 2 PWM_FAN2 1\r\n',
);

// 16 perimeter pads around a central region (synthetic, not a real device).
export const syntheticPackageBoard=Buffer.from(
  '<<format.asc>>\r\n0 0\r\n1 0\r\n1 1\r\n0 1\r\n<<pins.asc>>\r\nPart U6 (T)\r\n'+[
    ...[.38,.46,.54,.62].map(x=>[x,.3]),
    ...[.38,.46,.54,.62].map(y=>[.7,y]),
    ...[.62,.54,.46,.38].map(x=>[x,.7]),
    ...[.62,.54,.46,.38].map(y=>[.3,y]),
  ].map(([x,y],i)=>`${i+1} P${i+1} ${x} ${y} 1 NET${i+1} ${i+1}\r\n`).join(''),
);

// Separate generated fixture for page navigation; existing one-page hash remains unchanged.
export function multipagePdf(count=3){
 const kids=Array.from({length:count},(_,i)=>(4+i*2)+' 0 R').join(' ');
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids ['+kids+'] /Count '+count+' >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 for(let i=0;i<count;i++){const stream='BT /F1 20 Tf 40 680 Td (R1 VCC GND PAGE '+(i+1)+') Tj ET';objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 750] /Resources << /Font << /F1 3 0 R >> >> /Contents '+(5+i*2)+' 0 R >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');}
 let pdf='%PDF-1.4\n';const offsets=objects.map((body,i)=>{const offset=pdf.length;pdf+=(i+1)+' 0 obj\n'+body+'\nendobj\n';return offset;});
 const xref=pdf.length;pdf+='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n';for(const offset of offsets)pdf+=String(offset).padStart(10,'0')+' 00000 n \n';
 return Buffer.from(pdf+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
}
