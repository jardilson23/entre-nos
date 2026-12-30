# PRD — Entre Nós (v1)

**Slogan:** Nossa vida. Nosso dinheiro.

## Problema
Casais misturam finanças individuais e compartilhadas em planilhas e conversas soltas. Falta transparência sobre quem paga o quê, planejamento conjunto e hábito de revisar o dinheiro juntos.

## Proposta
Gestão financeira **híbrida**: cada pessoa tem sua área individual (privada por padrão) e o casal tem um espaço compartilhado (despesas da casa, dívidas, metas, planejamento, revisão mensal). Promove transparência, autonomia e colaboração, sem controle de um sobre o outro.

## Escopo da v1 (implementado)
Autenticação, espaço do casal e convite por link seguro (token com hash, validade, uso único) · receitas e salários recorrentes com confirmação explícita · despesas individuais/compartilhadas com divisão 50/50, proporcional à renda e personalizada · acerto entre integrantes · dívidas com parcelas, saldo e planejador (avalanche) · metas com contribuições (reservas virtuais) · planejamento mensal com aprovação do casal · calendário · notificações internas com preferências · "Aprender juntos" (10 aulas + desafios) · revisão mensal · simulador de compras · relatórios · assistente determinístico · gastos recorrentes · histórico de alterações (auditoria) · dashboard com gráficos reais.

## Princípios de produto
- Saldo exibido é **orçamentário estimado**, nunca "saldo bancário".
- Receita prevista ≠ recebida; despesa pendente ≠ paga; planejamento ≠ movimentação; contribuição a meta ≠ despesa; reserva de emergência ≠ dívida.
- Metas são reservas **virtuais** no planejamento; o app não movimenta dinheiro.
- Nenhuma IA/e-mail/push simulados: o assistente usa regras programadas e diz isso.

## Fora do escopo (preparado para o futuro)
Open Finance, conexão bancária, transferências/pagamentos, cartões, boletos, WhatsApp, cobrança/assinaturas, apps nativos, IA externa. O campo `couples.plan` e a camada de serviços (`backend/app/services`) abrem caminho para planos comerciais e novas integrações.

## Critérios de aceitação (v1)
Os 20 critérios do briefing original são cobertos pelos fluxos acima; os testes automatizados (backend e frontend) exercitam os principais.
