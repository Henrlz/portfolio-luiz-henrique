# Ligar a Paulinho Borracharia no Firebase

Com o Firebase ligado, todos os celulares ativados usam a mesma base. Dá para fazer tudo pelo navegador do celular. O plano gratuito (Spark) é suficiente para a oficina.

## 1. Criar o projeto
1. Abra https://console.firebase.google.com e toque em **Criar projeto**. O nome pode ser `paulinho-borracharia`. O Google Analytics pode ficar desligado.

## 2. Conta da loja (é ela que ativa os celulares)
1. Menu **Criação > Authentication > Vamos começar**.
2. Em **Método de login**, ative **E-mail/senha**.
3. Em **Usuários > Adicionar usuário**, crie o e-mail da loja e uma **senha forte**. Ela não é o código de 6 dígitos.
4. Em **Configurações > Ações do usuário**, desmarque **Ativar criação (inscrição)**. Assim ninguém consegue criar conta por fora.

## 3. Banco de dados
1. Menu **Criação > Firestore Database > Criar banco de dados**.
2. Local: `southamerica-east1 (São Paulo)`. Modo: **produção**.
3. Na aba **Regras**, apague o que estiver lá e cole o conteúdo do arquivo `firestore.rules`, trocando `EMAIL_DA_LOJA` pelo e-mail criado no passo 2, em minúsculas. Toque em **Publicar**.

## 4. Ligar o site ao projeto
1. Na engrenagem **Configurações do projeto**, em **Seus apps**, toque no ícone **</>** (Web), dê um nome e registre.
2. Copie o bloco `firebaseConfig = { ... }` que aparece.
3. No GitHub, abra `ferramentas/borracharia/firebase-config.js`, toque no lápis e troque `window.FIREBASE_CONFIG = null;` por `window.FIREBASE_CONFIG = { ...o que você copiou... };`.
4. Toque em **Commit changes** e espere de 1 a 2 minutos para o site atualizar.

## 5. Primeiro uso
1. Abra o sistema no celular e entre com o **e-mail e a senha da loja** (ativação, feita uma vez por aparelho).
2. Como a base está vazia, toque em **Começar a usar**. São criados os acessos **Gerência 111111** (controle total) e **Funcionário 222222**.
3. Faça o mesmo em cada celular da equipe. Daí em diante, todos entram só com o código.

## Bom saber
- **Sem internet** dá para consultar o que já foi carregado, mas nada é gravado. O sistema avisa, e a bolinha no topo fica vermelha.
- Se **dois celulares gravarem no mesmo instante**, o segundo é avisado e refaz. Nada é perdido nem duplicado.
- **Perdeu um celular?** Troque a senha da conta da loja no Firebase (Authentication > Usuários). Todos os aparelhos vão precisar ser ativados de novo.
- O **log de auditoria** não pode ser alterado nem apagado antes de 1 ano, nem por quem tem a conta da loja.
- A **demonstração** continua funcionando só no aparelho e não mexe na base.
