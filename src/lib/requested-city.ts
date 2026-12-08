export type RequestedCity={requested_municipality:string|null;requested_uf:string|null};
type City={id:string;name:string;uf:string};
export const brazilUF=["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
const norm=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g," ").toLowerCase();
export function requestedLabel(a:RequestedCity){return a.requested_municipality?[a.requested_municipality,a.requested_uf].filter(Boolean).join(" / "):"Não informado (cadastro anterior)";}
export function suggestedCity(a:RequestedCity,cities:City[]){
 if(!a.requested_municipality||!a.requested_uf)return "";
 const wanted=norm(a.requested_municipality);
 const matches=cities.filter(c=>c.uf?.toUpperCase()===a.requested_uf&&(norm(c.name)===wanted||norm(c.name.split(/\s+[–—-]\s+/)[0])===wanted));
 return matches.length===1?matches[0].id:"";
}
