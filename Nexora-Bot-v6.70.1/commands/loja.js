const { SlashCommandBuilder, EmbedBuilder, MessageFlags, PermissionFlagsBits } = require('discord.js');
const commerce = require('../systems/commerce/database');
const { canManage } = require('../utils/permissions');
const { getGuildConfig } = require('../utils/guild-customization');

const STATUS_LABELS={pending:'Aguardando pagamento',paid:'Pago',preparing:'Em preparação',delivered:'Entregue',cancelled:'Cancelado',refunded:'Reembolsado'};
function money(cents,currency='BRL'){try{return new Intl.NumberFormat('pt-BR',{style:'currency',currency}).format((Number(cents)||0)/100)}catch{return `${((Number(cents)||0)/100).toFixed(2)} ${currency}`}}
function theme(guildId){const c=getGuildConfig(guildId)?.theme?.primary||'#5865F2';return parseInt(String(c).replace('#',''),16)||0x5865F2}
function adminOnly(interaction){if(canManage(interaction.member))return false;interaction.reply({content:'❌ Apenas a equipe autorizada pode usar esta ação.',flags:MessageFlags.Ephemeral}).catch(()=>null);return true}
function sensitiveRole(role){if(!role||role.managed||!role.editable)return true;return [PermissionFlagsBits.Administrator,PermissionFlagsBits.ManageGuild,PermissionFlagsBits.ManageRoles,PermissionFlagsBits.BanMembers,PermissionFlagsBits.KickMembers].some(flag=>role.permissions?.has?.(flag));}

module.exports={
  data:new SlashCommandBuilder().setName('loja').setDescription('Loja, produtos, pedidos, cupons e avaliações.')
    .addSubcommand(s=>s.setName('catalogo').setDescription('Ver os produtos disponíveis.'))
    .addSubcommand(s=>s.setName('comprar').setDescription('Criar um pedido.').addIntegerOption(o=>o.setName('produto').setDescription('ID do produto').setRequired(true).setMinValue(1)).addIntegerOption(o=>o.setName('quantidade').setDescription('Quantidade').setMinValue(1).setMaxValue(50)).addStringOption(o=>o.setName('cupom').setDescription('Cupom de desconto')))
    .addSubcommand(s=>s.setName('pedidos').setDescription('Ver seus últimos pedidos.'))
    .addSubcommand(s=>s.setName('avaliar').setDescription('Avaliar um pedido entregue.').addStringOption(o=>o.setName('pedido').setDescription('Código ou ID do pedido').setRequired(true)).addIntegerOption(o=>o.setName('nota').setDescription('1 a 5 estrelas').setRequired(true).setMinValue(1).setMaxValue(5)).addStringOption(o=>o.setName('comentario').setDescription('Comentário').setMaxLength(500)))
    .addSubcommandGroup(g=>g.setName('produto').setDescription('Administração de produtos')
      .addSubcommand(s=>s.setName('criar').setDescription('Cadastrar produto').addStringOption(o=>o.setName('nome').setDescription('Nome').setRequired(true).setMaxLength(100)).addNumberOption(o=>o.setName('preco').setDescription('Preço em reais').setRequired(true).setMinValue(0)).addIntegerOption(o=>o.setName('estoque').setDescription('-1 = ilimitado').setMinValue(-1)).addStringOption(o=>o.setName('descricao').setDescription('Descrição').setMaxLength(900)).addRoleOption(o=>o.setName('cargo').setDescription('Cargo entregue quando o pedido for concluído')).addStringOption(o=>o.setName('imagem').setDescription('URL da imagem')))
      .addSubcommand(s=>s.setName('estoque').setDescription('Alterar estoque').addIntegerOption(o=>o.setName('produto').setDescription('ID do produto').setRequired(true).setMinValue(1)).addIntegerOption(o=>o.setName('quantidade').setDescription('-1 = ilimitado').setRequired(true).setMinValue(-1)))
      .addSubcommand(s=>s.setName('listar').setDescription('Listar produtos para a Staff')))
    .addSubcommandGroup(g=>g.setName('pedido').setDescription('Administração de pedidos')
      .addSubcommand(s=>s.setName('atualizar').setDescription('Atualizar status do pedido').addStringOption(o=>o.setName('pedido').setDescription('Código ou ID').setRequired(true)).addStringOption(o=>o.setName('status').setDescription('Novo status').setRequired(true).addChoices({name:'Aguardando pagamento',value:'pending'},{name:'Pago',value:'paid'},{name:'Em preparação',value:'preparing'},{name:'Entregue',value:'delivered'},{name:'Cancelado',value:'cancelled'},{name:'Reembolsado',value:'refunded'})))
      .addSubcommand(s=>s.setName('listar').setDescription('Listar últimos pedidos').addStringOption(o=>o.setName('status').setDescription('Filtrar status').addChoices({name:'Pendentes',value:'pending'},{name:'Pagos',value:'paid'},{name:'Preparação',value:'preparing'},{name:'Entregues',value:'delivered'},{name:'Cancelados',value:'cancelled'}))))
    .addSubcommandGroup(g=>g.setName('cupom').setDescription('Cupons')
      .addSubcommand(s=>s.setName('criar').setDescription('Criar cupom').addStringOption(o=>o.setName('codigo').setDescription('Código').setRequired(true).setMaxLength(40)).addStringOption(o=>o.setName('tipo').setDescription('Tipo').setRequired(true).addChoices({name:'Porcentagem',value:'percent'},{name:'Valor fixo',value:'fixed'})).addNumberOption(o=>o.setName('valor').setDescription('% ou R$').setRequired(true).setMinValue(0)).addIntegerOption(o=>o.setName('limite').setDescription('Máximo de usos; 0 = ilimitado').setMinValue(0)))
      .addSubcommand(s=>s.setName('listar').setDescription('Listar cupons'))),

  async execute(interaction){
    const guildId=interaction.guildId; const cfg=commerce.getSettings(guildId); const group=interaction.options.getSubcommandGroup(false); const sub=interaction.options.getSubcommand();
    try{
      if(!group && sub==='catalogo'){
        const products=commerce.listProducts(guildId,{activeOnly:true,limit:25}).filter(p=>p.stock!==0);
        const lines=products.map(p=>`**#${p.id} • ${p.name}** — ${money(p.priceCents,cfg.currency)}\n${p.description||'Sem descrição'}${p.stock>=0?`\nEstoque: **${p.stock}**`:''}`);
        return interaction.reply({embeds:[new EmbedBuilder().setColor(theme(guildId)).setTitle(`🛒 ${cfg.storeName}`).setDescription(lines.join('\n\n')||'Nenhum produto disponível no momento.').setFooter({text:'Use /loja comprar para fazer um pedido.'})],flags:MessageFlags.Ephemeral});
      }
      if(!group && sub==='comprar'){
        const order=commerce.createOrder({guildId,userId:interaction.user.id,productId:interaction.options.getInteger('produto',true),quantity:interaction.options.getInteger('quantidade')||1,couponCode:interaction.options.getString('cupom')||''});
        const text=[`**Pedido:** \`${order.code}\``,`**Produto:** ${order.productName} × ${order.quantity}`,`**Total:** ${money(order.totalCents,cfg.currency)}`,`**Status:** ${STATUS_LABELS[order.status]}`];
        if(cfg.paymentInstructions)text.push('',`**Pagamento**\n${cfg.paymentInstructions}`);
        return interaction.reply({embeds:[new EmbedBuilder().setColor(theme(guildId)).setTitle('✅ Pedido criado').setDescription(text.join('\n')).setFooter({text:'Guarde o código do pedido.'})],flags:MessageFlags.Ephemeral});
      }
      if(!group && sub==='pedidos'){
        const orders=commerce.listOrders(guildId,{userId:interaction.user.id,limit:15});
        return interaction.reply({embeds:[new EmbedBuilder().setColor(theme(guildId)).setTitle('📦 Meus pedidos').setDescription(orders.map(o=>`\`${o.code}\` • **${o.productName}** • ${money(o.totalCents,cfg.currency)} • ${STATUS_LABELS[o.status]||o.status}`).join('\n')||'Você ainda não fez pedidos.')],flags:MessageFlags.Ephemeral});
      }
      if(!group && sub==='avaliar'){
        commerce.addReview({guildId,orderId:interaction.options.getString('pedido',true),userId:interaction.user.id,rating:interaction.options.getInteger('nota',true),comment:interaction.options.getString('comentario')||''});
        return interaction.reply({content:'⭐ Avaliação registrada. Obrigado!',flags:MessageFlags.Ephemeral});
      }
      if(group==='produto'){
        if(adminOnly(interaction))return;
        if(sub==='criar'){
          const price=Math.round(interaction.options.getNumber('preco',true)*100);
          const selectedRole=interaction.options.getRole('cargo');if(selectedRole&&sensitiveRole(selectedRole))return interaction.reply({content:'❌ Esse cargo é administrativo/sensível e não pode ser vendido automaticamente.',flags:MessageFlags.Ephemeral});const p=commerce.createProduct({guildId,name:interaction.options.getString('nome',true),description:interaction.options.getString('descricao')||'',priceCents:price,stock:interaction.options.getInteger('estoque')??-1,roleId:selectedRole?.id||'',imageUrl:interaction.options.getString('imagem')||'',createdBy:interaction.user.id});
          return interaction.reply({content:`✅ Produto **#${p.id} ${p.name}** criado por ${money(p.priceCents,cfg.currency)}.`,flags:MessageFlags.Ephemeral});
        }
        if(sub==='estoque'){
          const p=commerce.updateProduct(guildId,interaction.options.getInteger('produto',true),{stock:interaction.options.getInteger('quantidade',true)});if(!p)return interaction.reply({content:'❌ Produto não encontrado.',flags:MessageFlags.Ephemeral});
          return interaction.reply({content:`✅ Estoque de **${p.name}** agora é **${p.stock<0?'ilimitado':p.stock}**.`,flags:MessageFlags.Ephemeral});
        }
        const products=commerce.listProducts(guildId,{limit:50});return interaction.reply({content:products.map(p=>`#${p.id} • ${p.active?'🟢':'⚫'} **${p.name}** • ${money(p.priceCents,cfg.currency)} • estoque ${p.stock<0?'∞':p.stock}`).join('\n')||'Nenhum produto.',flags:MessageFlags.Ephemeral});
      }
      if(group==='pedido'){
        if(adminOnly(interaction))return;
        if(sub==='listar'){const orders=commerce.listOrders(guildId,{status:interaction.options.getString('status')||null,limit:40});return interaction.reply({content:orders.map(o=>`\`${o.code}\` • <@${o.userId}> • **${o.productName}** • ${money(o.totalCents,cfg.currency)} • ${STATUS_LABELS[o.status]||o.status}`).join('\n')||'Nenhum pedido.',flags:MessageFlags.Ephemeral});}
        const order=commerce.setOrderStatus(guildId,interaction.options.getString('pedido',true),interaction.options.getString('status',true),interaction.user.id);if(!order)return interaction.reply({content:'❌ Pedido não encontrado.',flags:MessageFlags.Ephemeral});
        let delivery='';
        if(order.status==='delivered'&&order.productRoleId){const member=await interaction.guild.members.fetch(order.userId).catch(()=>null);const role=interaction.guild.roles.cache.get(order.productRoleId);if(member&&role&&!sensitiveRole(role)){await member.roles.add(role,'Compra entregue pela Nexora').catch(()=>null);delivery=' Cargo entregue automaticamente.';}}
        return interaction.reply({content:`✅ Pedido \`${order.code}\` → **${STATUS_LABELS[order.status]}**.${delivery}`,flags:MessageFlags.Ephemeral});
      }
      if(group==='cupom'){
        if(adminOnly(interaction))return;
        if(sub==='criar'){const kind=interaction.options.getString('tipo',true);let value=interaction.options.getNumber('valor',true);if(kind==='fixed')value=Math.round(value*100);const c=commerce.createCoupon({guildId,code:interaction.options.getString('codigo',true),kind,value,maxUses:interaction.options.getInteger('limite')||0,createdBy:interaction.user.id});return interaction.reply({content:`✅ Cupom **${c.code}** criado.`,flags:MessageFlags.Ephemeral});}
        const coupons=commerce.listCoupons(guildId);return interaction.reply({content:coupons.map(c=>`**${c.code}** • ${c.kind==='percent'?`${c.value}%`:money(c.value,cfg.currency)} • usos ${c.uses}${c.maxUses?`/${c.maxUses}`:'/∞'} • ${c.active?'🟢':'⚫'}`).join('\n')||'Nenhum cupom.',flags:MessageFlags.Ephemeral});
      }
    }catch(error){if(interaction.replied||interaction.deferred)return;return interaction.reply({content:`❌ ${error.message||'Não foi possível concluir a ação.'}`,flags:MessageFlags.Ephemeral});}
  }
};
