// Presentation only: keep source records and visitor-written inquiry drafts intact.
// Explicit phrases avoid changing proper names such as “ForJu United”.
export function forjuVoice(text:string,english:boolean):string {
  const phrases=english?[
    ['ForJu offers','We offer'],['ForJu provides','We provide'],['ForJu supports','We support'],
    ['ForJu helps','We help'],['ForJu connects','We connect'],['ForJu can','We can'],
    ['ForJu is','We are'],['ForJu does not','We do not'],['ForJu cannot','We cannot'],
    ['ask ForJu','ask us'],['contact ForJu','contact us'],['support ForJu','support us'],
    ['through ForJu','through us'],['with ForJu','with us'],['to ForJu','to us'],
  ]:[
    ['ForJu bietet','Wir bieten'],['ForJu unterstützt','Wir unterstützen'],['ForJu hilft','Wir helfen'],
    ['ForJu verbindet','Wir verbinden'],['ForJu vermittelt','Wir vermitteln'],['ForJu organisiert','Wir organisieren'],
    ['ForJu kann','Wir können'],['ForJu ist','Wir sind'],['ForJu hat','Wir haben'],
    ['bei ForJu','bei uns'],['über ForJu','über uns'],['mit ForJu','mit uns'],['an ForJu','an uns'],
  ];
  let answer=text;
  for(const [from,to] of phrases)answer=answer.replace(new RegExp('\\b'+from+'\\b(?! Compass| United)','g'),to);
  return answer;
}
