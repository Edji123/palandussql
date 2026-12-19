/* Configuração de vendas/afiliados: valores de partida + os que o administrador publica no painel (chave "sales" do conteúdo). */
(function(){
var DEF={
 moeda:'Kz',
 nota:'Preços em Kwanzas (Kz). Os valores e as condições podem mudar.',
 planos:[
  {nome:'Grátis',preco:0,per:'',alt:'',desc:'Para experimentar.',itens:['Conta com progresso guardado','Cenários iniciais','Missões básicas','Funciona sem internet'],btn:'Começar grátis',top:false},
  {nome:'Completo',preco:2500,per:'/mês',alt:'ou 20.000 Kz por ano',desc:'Tudo do app, sem limites.',itens:['Todos os 7 cenários e 23 profissões','Missões e pontos completos','Telemóvel virtual e Socializa','Hacker Virtual completo','Sem anúncios'],btn:'Escolher Completo',top:true},
  {nome:'Escolas e turmas',preco:null,per:'',alt:'',desc:'Para professores e instituições.',itens:['Vários alunos com a mesma conta de turma','Apoio na configuração','Preço por turma, a combinar'],btn:'Criar conta',top:false}
 ],
 contacto:{
  titulo:'Fala connosco',
  texto:'Dúvidas, escolas, pagamentos ou parcerias? Contacta-nos (dados fictícios, serão alterados).',
  whatsapp:'+244 900 000 000',tel:'+244 900 000 000',email:'ola@exemplo.ao',
  endereco:'Rua Exemplo, 123, Luanda, Angola',horario:'Seg–Sex, 8h–17h',
  instagram:'@palandus.exemplo',facebook:'facebook.com/palandus.exemplo'
 },
 afil:{
  preco:2500,
  niveis:[{nome:'Bronze',min:1,de:'1 a 9 pessoas',pct:15,top:false},{nome:'Prata',min:10,de:'10 a 49 pessoas',pct:20,top:true},{nome:'Ouro',min:50,de:'50 ou mais pessoas',pct:25,top:false}],
  pagamento:'Pagamento das comissões todo o mês, por transferência ou Multicaixa Express (a definir).'
 }
};
function isO(x){return x&&typeof x==='object'&&!Array.isArray(x)}
function merge(d,s){
 var o=JSON.parse(JSON.stringify(d));if(!isO(s))return o;
 if(typeof s.moeda==='string'&&s.moeda.trim())o.moeda=s.moeda.trim();
 if(typeof s.nota==='string')o.nota=s.nota;
 if(Array.isArray(s.planos)&&s.planos.length)o.planos=s.planos.filter(isO).map(function(p){return{nome:String(p.nome||''),preco:(p.preco===null||p.preco===''||p.preco===undefined||isNaN(+p.preco))?null:+p.preco,per:String(p.per||''),alt:String(p.alt||''),desc:String(p.desc||''),itens:Array.isArray(p.itens)?p.itens.map(String).filter(Boolean):[],btn:String(p.btn||'Criar conta'),top:!!p.top}});
 if(isO(s.contacto))for(var k in o.contacto)if(typeof s.contacto[k]==='string')o.contacto[k]=s.contacto[k];
 if(isO(s.afil)){
  if(!isNaN(+s.afil.preco)&&+s.afil.preco>0)o.afil.preco=+s.afil.preco;
  if(typeof s.afil.pagamento==='string')o.afil.pagamento=s.afil.pagamento;
  if(Array.isArray(s.afil.niveis)&&s.afil.niveis.length)o.afil.niveis=s.afil.niveis.filter(isO).map(function(n){return{nome:String(n.nome||''),min:Math.max(1,+n.min||1),de:String(n.de||''),pct:Math.min(100,Math.max(0,+n.pct||0)),top:!!n.top}}).sort(function(a,b){return a.min-b.min});
 }
 return o;
}
function esc(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function digits(t){return String(t||'').replace(/\D/g,'')}
function contactHTML(c){
 var r=[];
 if(c.whatsapp)r.push('<a class="ct" href="https://wa.me/'+digits(c.whatsapp)+'" target="_blank" rel="noopener"><b>WhatsApp</b><span>'+esc(c.whatsapp)+'</span></a>');
 if(c.tel)r.push('<a class="ct" href="tel:'+esc(c.tel.replace(/[^\d+]/g,''))+'"><b>Telefone</b><span>'+esc(c.tel)+'</span></a>');
 if(c.email)r.push('<a class="ct" href="mailto:'+esc(c.email)+'"><b>E-mail</b><span>'+esc(c.email)+'</span></a>');
 if(c.endereco)r.push('<div class="ct"><b>Endereço</b><span>'+esc(c.endereco)+'</span></div>');
 if(c.horario)r.push('<div class="ct"><b>Horário</b><span>'+esc(c.horario)+'</span></div>');
 if(c.instagram)r.push('<div class="ct"><b>Instagram</b><span>'+esc(c.instagram)+'</span></div>');
 if(c.facebook)r.push('<div class="ct"><b>Facebook</b><span>'+esc(c.facebook)+'</span></div>');
 return '<h2>'+esc(c.titulo)+'</h2><p class="l">'+esc(c.texto)+'</p><div class="cts">'+r.join('')+'</div>';
}
var KEY='palandus.sales',cur=DEF;
try{var c=JSON.parse(localStorage.getItem(KEY)||'null');if(c)cur=merge(DEF,c)}catch(e){}
window.SALES={DEF:DEF,cfg:function(){return cur},esc:esc,contactHTML:contactHTML,
 load:function(render){
  render(cur);
  try{
   fetch('/api/sb/rest/v1/rpc/get_content',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(function(r){return r.ok?r.json():null}).then(function(d){
    if(!d||!isO(d))return;var s=d.sales;try{localStorage.setItem(KEY,JSON.stringify(s||null))}catch(e){}
    var n=merge(DEF,s);if(JSON.stringify(n)!==JSON.stringify(cur)){cur=n;render(cur)}
   }).catch(function(){});
  }catch(e){}
 }};
})();
