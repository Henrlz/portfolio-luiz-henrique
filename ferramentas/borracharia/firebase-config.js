/* Configuração do Firebase da Paulinho Borracharia.

   Enquanto FIREBASE_CONFIG for null, o sistema funciona só no aparelho
   (cada celular com a sua própria base).

   Para todos os celulares usarem a mesma base, troque o null pelo objeto
   que o Firebase mostra em: Configurações do projeto > Seus apps > App da Web.
   Esses dados só identificam o projeto e podem ficar públicos: quem protege a
   base são as regras do Firestore (arquivo firestore.rules) e a conta da loja.

   Exemplo do formato (os valores são do seu projeto):

   window.FIREBASE_CONFIG = {
     apiKey: "...",
     authDomain: "seu-projeto.firebaseapp.com",
     projectId: "seu-projeto",
     storageBucket: "seu-projeto.appspot.com",
     messagingSenderId: "...",
     appId: "..."
   };
*/
window.FIREBASE_CONFIG = null;

/* Nome da pasta da oficina dentro do Firestore (lojas/paulinho/...). */
window.LOJA_ID = 'paulinho';
