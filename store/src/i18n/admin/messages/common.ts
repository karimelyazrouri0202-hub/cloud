import type { Entries } from './types';

/** The frame of the panel: menus, sign-in, account, languages and words used on many pages. */
const common: Entries = {
  'لوحة التحكم': ['Administration', 'Admin', 'Administración'],
  // src/app/admin/(panel)/account/page.tsx
  "حسابي": ["Mon compte", "My account", "Mi cuenta"],
  "لغة لوحة التحكم": ["Langue de l'administration", "Admin language", "Idioma del panel"],
  "تتغير بها كل القوائم والصفحات والأزرار في لوحة التحكم، لك وحدك. لغات المتجر نفسه تبقى كما هي.": ["Change la langue de tous les menus, pages et boutons de l'administration, pour vous seul. Les langues de la boutique ne changent pas.", "Changes every menu, page and button of the admin, for you only. Your store's own languages stay the same.", "Cambia todos los menús, páginas y botones del panel, solo para ti. Los idiomas de la tienda no cambian."],
  "تغيير كلمة المرور": ["Changer le mot de passe", "Change password", "Cambiar la contraseña"],
  "كلمة المرور الحالية": ["Mot de passe actuel", "Current password", "Contraseña actual"],
  "كلمة المرور الجديدة": ["Nouveau mot de passe", "New password", "Nueva contraseña"],
  "10 أحرف على الأقل.": ["10 caractères minimum.", "At least 10 characters.", "Al menos 10 caracteres."],
  "تأكيد كلمة المرور الجديدة": ["Confirmer le nouveau mot de passe", "Confirm new password", "Confirmar la nueva contraseña"],
  "جارٍ الحفظ…": ["Enregistrement…", "Saving…", "Guardando…"],
  // src/app/admin/(panel)/choices.ts
  " (موقوفة)": [" (en pause)", " (paused)", " (en pausa)"],
  // src/app/admin/actions.ts
  "محاولات كثيرة. انتظر 15 دقيقة ثم حاول مجدداً.": ["Trop de tentatives. Attendez 15 minutes puis réessayez.", "Too many attempts. Wait 15 minutes and try again.", "Demasiados intentos. Espera 15 minutos y vuelve a intentarlo."],
  "أدخل البريد الإلكتروني وكلمة المرور.": ["Saisissez l'e-mail et le mot de passe.", "Enter your email and password.", "Introduce el correo electrónico y la contraseña."],
  "البريد الإلكتروني أو كلمة المرور غير صحيحة.": ["E-mail ou mot de passe incorrect.", "Incorrect email or password.", "Correo electrónico o contraseña incorrectos."],
  // src/app/admin/login/login-form.tsx
  "جارٍ الدخول…": ["Connexion…", "Signing in…", "Iniciando sesión…"],
  "دخول": ["Se connecter", "Sign in", "Iniciar sesión"],
  // src/app/admin/login/page.tsx
  "تسجيل الدخول": ["Connexion", "Sign in", "Iniciar sesión"],
  "تسجيل الدخول إلى لوحة التحكم": ["Connexion à l'administration", "Sign in to the admin", "Inicia sesión en el panel"],
  // src/components/admin/buttons.tsx
  "نسخ": ["Copier", "Copy", "Copiar"],
  "تم النسخ": ["Copié", "Copied", "Copiado"],
  // src/components/admin/settings-nav.tsx
  "إغلاق الإعدادات": ["Fermer les paramètres", "Close settings", "Cerrar la configuración"],
  "أقسام الإعدادات": ["Sections des paramètres", "Settings sections", "Secciones de la configuración"],
  "طلبات لم تصل": ["Commandes non transmises", "Orders not sent", "Pedidos no enviados"],
  // src/components/admin/settings-sections.ts
  "الاسم والشعار واللون وأرقام التواصل وحسابات التواصل الاجتماعي": ["Nom, logo, couleur, numéros de contact et réseaux sociaux", "Name, logo, color, contact numbers and social accounts", "Nombre, logotipo, color, números de contacto y redes sociales"],
  "الضمان وتنبيه المخزون وزر الطلب الثابت والأسئلة الجاهزة في كل المنتجات": ["Garantie, alerte de stock, bouton de commande fixe et questions prêtes pour tous les produits", "Guarantee, stock alert, sticky order button and ready-made questions for all products", "Garantía, aviso de stock, botón de pedido fijo y preguntas listas para todos los productos"],
  "المدينة والملاحظات والحماية من الطلبات المكررة": ["Ville, remarques et protection contre les commandes en double", "City, notes and duplicate order protection", "Ciudad, notas y protección contra pedidos duplicados"],
  "البيع والتوصيل": ["Vente et livraison", "Selling and delivery", "Venta y entrega"],
  "الدول والعملات وأسعار الصرف والمدن ورسوم التوصيل": ["Pays, devises, taux de change, villes et frais de livraison", "Countries, currencies, exchange rates, cities and delivery fees", "Países, monedas, tipos de cambio, ciudades y gastos de envío"],
  "إرسال الطلبات إلى Google Sheets وCOD Services وWebhook": ["Envoi des commandes vers Google Sheets, COD Services et Webhook", "Send orders to Google Sheets, COD Services and Webhook", "Envío de pedidos a Google Sheets, COD Services y Webhook"],
  "بكسل Meta وTikTok وGoogle لكل دولة": ["Pixels Meta, TikTok et Google par pays", "Meta, TikTok and Google pixels per country", "Píxeles de Meta, TikTok y Google por país"],
  "الحماية والفريق": ["Sécurité et équipe", "Protection and team", "Protección y equipo"],
  "أرقام وعناوين تُرفض طلباتها، والحظر التلقائي بعد المرتجعات": ["Numéros et adresses dont les commandes sont refusées, et blocage automatique après des retours", "Numbers and addresses whose orders are refused, and automatic blocking after returns", "Números y direcciones cuyos pedidos se rechazan, y bloqueo automático tras devoluciones"],
  "حسابات فريقك ودور كل واحد": ["Les comptes de votre équipe et le rôle de chacun", "Your team's accounts and each member's role", "Las cuentas de tu equipo y el rol de cada uno"],
  // src/components/admin/sidebar.tsx
  "المتجر الإلكتروني": ["Boutique en ligne", "Online Store", "Tienda online"],
  "بحث في الطلبات": ["Rechercher", "Search orders", "Buscar pedidos"],
  "بحث في الطلبات: رقم الطلب، الهاتف أو الاسم": ["Rechercher des commandes : numéro, téléphone ou nom", "Search orders: number, phone or name", "Buscar pedidos: número, teléfono o nombre"],
  "{label}: {n} جديدة": ["{label} : {n} nouvelles", "{label}: {n} new", "{label}: {n} nuevos"],
  "عرض المتجر": ["Voir la boutique", "View store", "Ver la tienda"],
  "القائمة الرئيسية": ["Menu principal", "Main menu", "Menú principal"],
  "قنوات البيع": ["Canaux de vente", "Sales channels", "Canales de venta"],
  "طلبات لم تصل إلى ربط الطلبات": ["Commandes non transmises aux connexions", "Orders that did not reach a connection", "Pedidos que no llegaron a una conexión"],
  "تسجيل الخروج": ["Se déconnecter", "Sign out", "Cerrar sesión"],
  "القائمة": ["Menu", "Menu", "Menú"],
  // src/i18n/admin/format.ts
  "{n, plural, zero {# طلب} one {طلب واحد} two {طلبان} few {# طلبات} many {# طلباً} other {# طلب}}": ["{n, plural, one {# commande} other {# commandes}}", "{n, plural, one {# order} other {# orders}}", "{n, plural, one {# pedido} other {# pedidos}}"],
  // src/lib/roles.ts
  "المالك": ["Propriétaire", "Owner", "Propietario"],
  "مدير": ["Gestionnaire", "Manager", "Gerente"],
  "موظف تأكيد": ["Agent de confirmation", "Confirmation agent", "Agente de confirmación"],
};

export default common;
