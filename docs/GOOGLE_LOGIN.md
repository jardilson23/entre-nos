# Entrar com o Google (planejado)

Hoje o botão **Continuar com Google** aparece nas telas de login e cadastro, mas só mostra o aviso "chega em breve". Para ligar de verdade:

## O que você faz (uma vez, grátis)
1. Acesse console.cloud.google.com e crie um projeto (ex.: "Entre Nós").
2. Em **APIs e serviços → Tela de consentimento OAuth**, escolha "Externo", informe o nome do app e o seu e-mail. Enquanto estiver em modo de teste, adicione o e-mail de vocês dois como usuários de teste. Confira na tela as regras vigentes para publicar o app.
3. Em **Credenciais → Criar credenciais → ID do cliente OAuth → Aplicativo da Web**, informe em "Origens JavaScript autorizadas" o endereço do site (https://...onrender.com) e `http://localhost:5173`.
4. Copie o **ID do cliente** (termina em `.apps.googleusercontent.com`). Ele é público. **Nunca compartilhe a "chave secreta"**, e não precisamos dela.

## O que eu faço
- Frontend: botão oficial do Google que devolve um token de identidade; variável `VITE_GOOGLE_CLIENT_ID`.
- Backend: `POST /auth/google` valida a assinatura, o emissor, o público (`GOOGLE_CLIENT_ID`) e se o e-mail está verificado. Vincula pelo e-mail a uma conta existente ou cria uma nova, inclusive pelo link de convite.
- Banco: migração para permitir contas sem senha.
- Testes automatizados com a verificação simulada, e guia de configuração no Render.
