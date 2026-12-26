(() => {
  "use strict";
  // ARFTECH customer preferences foundation. Deliberately independent of wallet,
  // checkout, authentication and payment modules.
  const KEY = "arftech.customer.preferences.v1";
  const LANGUAGES = [
    ["en", "English"], ["fr", "Français"], ["ha", "Hausa"],
    ["yo", "Yorùbá"], ["ig", "Igbo"], ["ar", "العربية"]
  ];
  const defaults = { theme: "system", language: "en" };
  const read = () => {
    try {
      const stored = JSON.parse(localStorage.getItem(KEY) || "{}");
      return {
        theme: ["system", "light", "dark"].includes(stored.theme) ? stored.theme : defaults.theme,
        language: LANGUAGES.some(([code]) => code === stored.language) ? stored.language : defaults.language
      };
    } catch { return { ...defaults }; }
  };
  let preferences = read();
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(preferences)); } catch {}
  };
  const applyTheme = () => {
    const systemPrefersDark = window.matchMedia?.("(prefers-color-scheme: dark)")?.matches === true;
    const dark = preferences.theme === "dark" || (preferences.theme === "system" && systemPrefersDark);
    document.documentElement.dataset.arfTheme = dark ? "dark" : "light";
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.content = dark ? "#0b120e" : "#f5f8f5";
  };
  const applyLanguage = () => {
    document.documentElement.lang = preferences.language;
    document.documentElement.dir = preferences.language === "ar" ? "rtl" : "ltr";
    document.documentElement.dataset.arfLanguage = preferences.language;
    refreshTranslations();
    applyPreferenceLabels();
    document.dispatchEvent(new CustomEvent("arftech:languagechange", { detail: { language: preferences.language } }));
  };

  // Exact-phrase translation layer for the customer Store and Digital Services.
  // Only known interface phrases are translated; customer names, balances,
  // prices, product data, IDs and transaction records remain untouched.
  const translations = {
    fr: {
      "Skip to main content":"Aller au contenu principal","Building practical technology for a connected world":"Créer des technologies utiles pour un monde connecté",
      "About":"À propos","Solutions":"Solutions","Our approach":"Notre approche","Industries":"Secteurs","Let's talk":"Parlons-en",
      "PRODUCTS • EQUIPMENT • SOLUTIONS":"PRODUITS • ÉQUIPEMENTS • SOLUTIONS","Discover the":"Découvrez la","right solution.":"bonne solution.",
      "Browse the collection":"Parcourir la collection","EXPLORE. FIND. CONNECT.":"EXPLOREZ. TROUVEZ. CONNECTEZ.","THE ARFTECH COLLECTION":"LA COLLECTION ARFTECH",
      "Find what you":"Trouvez ce dont vous","need.":"avez besoin.","Clear":"Effacer","All categories":"Toutes les catégories","Sort":"Trier",
      "Recommended":"Recommandé","Newest":"Plus récents","Price: low to high":"Prix : croissant","Price: high to low":"Prix : décroissant","Name":"Nom",
      "DIRECT ENQUIRY":"DEMANDE DIRECTE","Let’s find the":"Trouvons la","right fit.":"solution adaptée.","Send an enquiry":"Envoyer une demande",
      "Complete the short form. Your enquiry will be sent securely to ARFTECH.":"Remplissez le court formulaire. Votre demande sera envoyée en toute sécurité à ARFTECH.",
      "Full name":"Nom complet","Phone number":"Numéro de téléphone","Email address":"Adresse e-mail","Product or service":"Produit ou service",
      "How can we help?":"Comment pouvons-nous vous aider?","Select an enquiry type":"Sélectionnez un type de demande","Request a quotation":"Demander un devis",
      "Check availability":"Vérifier la disponibilité","Arrange a booking or demonstration":"Organiser une réservation ou une démonstration","Urgent request":"Demande urgente",
      "Request advice or consultation":"Demander un conseil ou une consultation","Discuss a business requirement":"Discuter d'un besoin professionnel",
      "Additional details":"Informations complémentaires","Submit enquiry":"Envoyer la demande","BACK TO TOP ↑":"RETOUR EN HAUT ↑",
      "Your account.":"Votre compte.","Your connected services.":"Vos services connectés.","Try again":"Réessayer",
      "Full name (for new accounts)":"Nom complet (pour les nouveaux comptes)","Password":"Mot de passe","Sign in":"Se connecter","Create account":"Créer un compte",
      "Verify your email":"Vérifiez votre e-mail","Verification code":"Code de vérification","Verify email":"Vérifier l'e-mail","Resend code":"Renvoyer le code",
      "Reset your password":"Réinitialiser votre mot de passe","New password":"Nouveau mot de passe","Save new password":"Enregistrer le nouveau mot de passe",
      "Forgot password?":"Mot de passe oublié?","Continue with Google":"Continuer avec Google","Welcome back,":"Bon retour,",
      "View or update your profile":"Voir ou modifier votre profil","YOUR ACCOUNT AT A GLANCE":"APERÇU DE VOTRE COMPTE",
      "Available wallet balance":"Solde disponible du portefeuille","Wallet activity":"Activité du portefeuille","Buy mobile airtime":"Acheter du crédit mobile",
      "Buy mobile data":"Acheter des données mobiles","Recipient phone number":"Numéro de téléphone du destinataire","Refresh all networks":"Actualiser tous les réseaux",
      "ARFTECH SERVICE CENTRE":"CENTRE DE SERVICES ARFTECH","Choose a category":"Choisissez une catégorie","Search services":"Rechercher des services",
      "Airtime":"Crédit téléphonique","Data bundles":"Forfaits Internet","Unique Store":"Boutique Unique","Unique Services":"Services Unique",
      "Your profile":"Votre profil","Phone number":"Numéro de téléphone","Country code":"Indicatif du pays","Preferred currency":"Devise préférée",
      "Save profile":"Enregistrer le profil","Sign out":"Se déconnecter","Cancel":"Annuler","Available balance":"Solde disponible","Add to cart":"Ajouter au panier","View cart":"Voir le panier","Checkout":"Passer à la caisse","Continue shopping":"Continuer les achats","Your cart":"Votre panier","Shopping cart":"Panier","Order summary":"Récapitulatif de la commande","Subtotal":"Sous-total","Delivery":"Livraison","Delivery fee":"Frais de livraison","Total":"Total","Place order":"Valider la commande","Pay now":"Payer maintenant","Payment method":"Mode de paiement","Pay with Paystack":"Payer avec Paystack","Pay with ARFTECH Wallet":"Payer avec le portefeuille ARFTECH","Free delivery":"Livraison gratuite","Normal delivery":"Livraison standard","Fast delivery":"Livraison express","Update your shipping details":"Mettre à jour vos coordonnées de livraison","Edit delivery address":"Modifier l’adresse de livraison","Delivery address":"Adresse de livraison","State":"État","Local government area":"Zone de gouvernement local","Select state":"Sélectionner un État","Select local government area":"Sélectionner une zone","Search products":"Rechercher des produits","Product details":"Détails du produit","Read more":"Lire la suite","Make enquiry":"Faire une demande","Add money":"Ajouter de l’argent","Transaction history":"Historique des transactions","Recent transactions":"Transactions récentes","Service":"Service","Data":"Données mobiles","Airtime":"Crédit téléphonique","Confirm":"Confirmer","Back":"Retour","Close":"Fermer","Loading...":"Chargement...","No products found":"Aucun produit trouvé","In stock":"En stock","Out of stock":"Rupture de stock","Quantity":"Quantité","Apply":"Appliquer","Save changes":"Enregistrer les modifications",
      "ARFTECH home":"Accueil ARFTECH",
      "ARFTECH emblem":"Emblème ARFTECH",
      "Open navigation":"Ouvrir la navigation",
      "Close navigation":"Fermer la navigation",
      "Return to ARFTECH home":"Retour à l’accueil ARFTECH",
      "ARFTECH featured announcements":"Annonces à la une d’ARFTECH",
      "Promotional slider controls":"Commandes du carrousel promotionnel",
      "Previous slide":"Diapositive précédente",
      "Choose a featured slide":"Choisir une diapositive à la une",
      "Show slide 1":"Afficher la diapositive 1",
      "Show slide 2":"Afficher la diapositive 2",
      "Show slide 3":"Afficher la diapositive 3",
      "Next slide":"Diapositive suivante",
      "Pause automatic sliding":"Mettre le défilement automatique en pause",
      "Enquire about software and digital platforms":"Demander des informations sur les logiciels et plateformes numériques",
      "Catalogue search, categories and recommendations":"Recherche dans le catalogue, catégories et recommandations",
      "Search the product catalogue":"Rechercher dans le catalogue de produits",
      "Search products, brands or solutions…":"Rechercher des produits, marques ou solutions…",
      "Search products, brands or solutions":"Rechercher des produits, marques ou solutions",
      "Product categories":"Catégories de produits",
      "Sort products":"Trier les produits",
      "Selected item or what you need":"Article sélectionné ou besoin recherché",
      "Add specifications or any helpful details":"Ajoutez des spécifications ou toute information utile",
      "Your name":"Votre nom",
      "At least 8 characters":"Au moins 8 caractères",
      "Enter code":"Saisir le code",
      "Open your customer profile to view or update your details":"Ouvrir votre profil client pour consulter ou modifier vos informations",
      "Your intelligent wallet":"Votre portefeuille intelligent",
      "Financial and account overview":"Aperçu financier et du compte",
      "Back to networks":"Retour aux réseaux",
      "Airtime amount":"Montant du crédit téléphonique",
      "Close service centre":"Fermer le centre de services",
      "Try airtime, data or store":"Essayez le crédit, les données ou la boutique",
      "Close profile":"Fermer le profil",
      "Customer dashboard":"Tableau de bord client"
    },
    ha: {
      "Skip to main content":"Tsallaka zuwa babban abun ciki","Building practical technology for a connected world":"Gina fasaha mai amfani don duniya mai haɗin kai",
      "About":"Game da mu","Solutions":"Hanyoyin warware matsaloli","Our approach":"Hanyarmu","Industries":"Fannonin aiki","Let's talk":"Mu tattauna",
      "PRODUCTS • EQUIPMENT • SOLUTIONS":"KAYAYYAKI • KAYAN AIKI • MAFITA","Discover the":"Gano","right solution.":"mafita mai dacewa.",
      "Browse the collection":"Duba kayayyaki","EXPLORE. FIND. CONNECT.":"Bincika. Nemo. Haɗu.","THE ARFTECH COLLECTION":"TARIN ARFTECH",
      "Find what you":"Nemo abin da kake","need.":"bukata.","Clear":"Share","All categories":"Dukkan rukuni","Sort":"Jera",
      "Recommended":"Shawarar da aka bayar","Newest":"Sababbi","Price: low to high":"Farashi: daga ƙasa zuwa sama","Price: high to low":"Farashi: daga sama zuwa ƙasa","Name":"Suna",
      "DIRECT ENQUIRY":"TAMBAYA KAI TSAYE","Send an enquiry":"Aika tambaya","Full name":"Cikakken suna","Phone number":"Lambar waya","Email address":"Adireshin imel",
      "Product or service":"Kaya ko sabis","How can we help?":"Yaya za mu taimaka?","Select an enquiry type":"Zaɓi nau'in tambaya","Request a quotation":"Nemi farashi",
      "Check availability":"Duba samuwa","Urgent request":"Buƙata ta gaggawa","Additional details":"Ƙarin bayani","Submit enquiry":"Aika tambaya",
      "Your account.":"Asusunka.","Your connected services.":"Ayyukan da aka haɗa da kai.","Try again":"Sake gwadawa",
      "Password":"Kalmar sirri","Sign in":"Shiga","Create account":"Ƙirƙiri asusu","Verify your email":"Tabbatar da imel ɗinka",
      "Verification code":"Lambar tabbatarwa","Verify email":"Tabbatar da imel","Resend code":"Sake aika lambar",
      "Reset your password":"Sake saita kalmar sirri","New password":"Sabuwar kalmar sirri","Save new password":"Ajiye sabuwar kalmar sirri",
      "Forgot password?":"Ka manta kalmar sirri?","Continue with Google":"Ci gaba da Google","Welcome back,":"Barka da dawowa,",
      "View or update your profile":"Duba ko gyara bayanan asusunka","YOUR ACCOUNT AT A GLANCE":"TAKAITACCEN ASUSUNKA",
      "Available wallet balance":"Kuɗin da ke cikin walat","Wallet activity":"Ayyukan walat","Buy mobile airtime":"Sayi katin waya",
      "Buy mobile data":"Sayi bayanan intanet","Recipient phone number":"Lambar wayar mai karɓa","Refresh all networks":"Sabunta duk hanyoyin sadarwa",
      "ARFTECH SERVICE CENTRE":"CIBIYAR HIDIMAR ARFTECH","Choose a category":"Zaɓi rukuni","Search services":"Nemo ayyuka",
      "Airtime":"Katin waya","Data bundles":"Kunshin intanet","Unique Store":"Shagon Unique","Unique Services":"Ayyukan Unique",
      "Your profile":"Bayanan asusunka","Country code":"Lambar ƙasa","Preferred currency":"Kuɗin da ka fi so",
      "Save profile":"Ajiye bayanan asusu","Sign out":"Fita","Cancel":"Soke","Available balance":"Kuɗin da ke akwai","Add to cart":"Ƙara a cikin keken sayayya","View cart":"Duba keken sayayya","Checkout":"Kammala sayayya","Continue shopping":"Ci gaba da sayayya","Your cart":"Keken sayayyarka","Shopping cart":"Keken sayayya","Order summary":"Taƙaitaccen oda","Subtotal":"Jimillar farko","Delivery":"Isarwa","Delivery fee":"Kuɗin isarwa","Total":"Jimilla","Place order":"Aika oda","Pay now":"Biya yanzu","Payment method":"Hanyar biya","Pay with Paystack":"Biya ta Paystack","Pay with ARFTECH Wallet":"Biya ta walat ɗin ARFTECH","Free delivery":"Isarwa kyauta","Normal delivery":"Isarwa ta yau da kullum","Fast delivery":"Isarwa cikin sauri","Update your shipping details":"Sabunta bayanan isarwa","Edit delivery address":"Gyara adireshin isarwa","Delivery address":"Adireshin isarwa","State":"Jiha","Local government area":"Ƙaramar hukuma","Select state":"Zaɓi jiha","Select local government area":"Zaɓi ƙaramar hukuma","Search products":"Nemo kaya","Product details":"Bayanin kaya","Read more":"Karanta ƙari","Make enquiry":"Yi tambaya","Add money":"Ƙara kuɗi","Transaction history":"Tarihin mu'amaloli","Recent transactions":"Mu'amaloli na baya-bayan nan","Service":"Sabis","Data":"Bayanan intanet","Confirm":"Tabbatar","Back":"Koma baya","Close":"Rufe","Loading...":"Ana lodawa...","No products found":"Ba a sami kaya ba","In stock":"Akwai kaya","Out of stock":"Kaya sun ƙare","Quantity":"Adadi","Apply":"Aiwatar","Save changes":"Ajiye canje-canje",
      "ARFTECH home":"Shafin farko na ARFTECH",
      "ARFTECH emblem":"Alamar ARFTECH",
      "Open navigation":"Buɗe menu na kewayawa",
      "Close navigation":"Rufe menu na kewayawa",
      "Return to ARFTECH home":"Koma shafin farko na ARFTECH",
      "ARFTECH featured announcements":"Sanarwar ARFTECH da aka zaɓa",
      "Promotional slider controls":"Maɓallan tallace-tallace masu juyawa",
      "Previous slide":"Tallan da ya gabata",
      "Choose a featured slide":"Zaɓi tallan da aka haskaka",
      "Show slide 1":"Nuna tallan 1",
      "Show slide 2":"Nuna tallan 2",
      "Show slide 3":"Nuna tallan 3",
      "Next slide":"Tallan na gaba",
      "Pause automatic sliding":"Dakatar da juyawar tallace-tallace ta atomatik",
      "Enquire about software and digital platforms":"Yi tambaya game da manhajoji da dandamalin dijital",
      "Catalogue search, categories and recommendations":"Binciken kundin kaya, rukuni da shawarwari",
      "Search the product catalogue":"Nemo kaya a kundin",
      "Search products, brands or solutions…":"Nemo kaya, alamomin kasuwanci ko mafita…",
      "Search products, brands or solutions":"Nemo kaya, alamomin kasuwanci ko mafita",
      "Product categories":"Rukunin kaya",
      "Sort products":"Jera kaya",
      "Selected item or what you need":"Kayan da aka zaɓa ko abin da kake buƙata",
      "Add specifications or any helpful details":"Ƙara bayanan fasaha ko wasu bayanai masu taimako",
      "Your name":"Sunanka",
      "At least 8 characters":"Aƙalla haruffa 8",
      "Enter code":"Shigar da lamba",
      "Open your customer profile to view or update your details":"Buɗe bayanan abokin ciniki don dubawa ko gyarawa",
      "Your intelligent wallet":"Walat ɗinka mai wayo",
      "Financial and account overview":"Taƙaitaccen kuɗi da asusu",
      "Back to networks":"Koma zuwa hanyoyin sadarwa",
      "Airtime amount":"Adadin katin waya",
      "Close service centre":"Rufe cibiyar hidima",
      "Try airtime, data or store":"Gwada katin waya, intanet ko shago",
      "Close profile":"Rufe bayanan asusu",
      "Customer dashboard":"Shafin kula da asusun abokin ciniki"
    },
    yo: {
      "Skip to main content":"Fo sí àkóónú pàtàkì","Building practical technology for a connected world":"Ṣíṣe ìmọ̀ ẹ̀rọ tó wúlò fún ayé tó so pọ̀",
      "About":"Nípa wa","Solutions":"Àwọn ojútùú","Our approach":"Ọ̀nà iṣẹ́ wa","Industries":"Àwọn ẹ̀ka iṣẹ́","Let's talk":"Ẹ jẹ́ ká sọ̀rọ̀",
      "PRODUCTS • EQUIPMENT • SOLUTIONS":"ỌJÀ • OHUN ÈLÒ • ÀWỌN OJÚTÙÚ","Discover the":"Ṣàwárí","right solution.":"ojútùú tó yẹ.",
      "Browse the collection":"Wo àwọn ọjà","EXPLORE. FIND. CONNECT.":"ṢÀWÁRÍ. RÍ. SOPỌ̀.","THE ARFTECH COLLECTION":"ÀKÓJỌ ARFTECH",
      "Find what you":"Wá ohun tí o","need.":"nílò.","Clear":"Pa rẹ́","All categories":"Gbogbo ẹ̀ka","Sort":"Tò lẹ́sẹẹsẹ",
      "Recommended":"Èyí tí a dábàá","Newest":"Tuntun jù","Price: low to high":"Iye: kékeré sí ńlá","Price: high to low":"Iye: ńlá sí kékeré","Name":"Orúkọ",
      "DIRECT ENQUIRY":"ÌBÉÈRÈ TAARA","Send an enquiry":"Fi ìbéèrè ránṣẹ́","Full name":"Orúkọ kíkún","Phone number":"Nọ́ńbà fóònù","Email address":"Àdírẹ́sì í-meèlì",
      "Product or service":"Ọjà tàbí iṣẹ́","How can we help?":"Báwo la ṣe lè ràn ọ́ lọ́wọ́?","Select an enquiry type":"Yan irú ìbéèrè","Request a quotation":"Béèrè iye owó",
      "Check availability":"Ṣàyẹ̀wò bó ṣe wà","Urgent request":"Ìbéèrè kánjú","Additional details":"Àlàyé àfikún","Submit enquiry":"Fi ìbéèrè sílẹ̀",
      "Your account.":"Àkọọ́lẹ̀ rẹ.","Your connected services.":"Àwọn iṣẹ́ tó sopọ̀ mọ́ ọ.","Try again":"Tún gbìyànjú",
      "Password":"Ọ̀rọ̀ aṣínà","Sign in":"Wọlé","Create account":"Ṣẹ̀dá àkọọ́lẹ̀","Verify your email":"Jẹ́rìí í-meèlì rẹ",
      "Verification code":"Kóòdù ìjẹ́rìí","Verify email":"Jẹ́rìí í-meèlì","Resend code":"Tún fi kóòdù ránṣẹ́",
      "Reset your password":"Tún ọ̀rọ̀ aṣínà rẹ ṣe","New password":"Ọ̀rọ̀ aṣínà tuntun","Save new password":"Fi ọ̀rọ̀ aṣínà tuntun pamọ́",
      "Forgot password?":"Ṣé o gbàgbé ọ̀rọ̀ aṣínà?","Continue with Google":"Tẹ̀síwájú pẹ̀lú Google","Welcome back,":"Ẹ káàbọ̀ padà,",
      "View or update your profile":"Wo tàbí ṣe àtúnṣe profaili rẹ","YOUR ACCOUNT AT A GLANCE":"ÀKÓSÓ ÀKỌỌ́LẸ̀ RẸ",
      "Available wallet balance":"Ìwọ̀ntúnwọ̀nsì owó tó wà","Wallet activity":"Ìṣe àpamọ́ owó","Buy mobile airtime":"Ra kírẹ́dí fóònù",
      "Buy mobile data":"Ra dátà fóònù","Recipient phone number":"Nọ́ńbà fóònù olùgbà","Refresh all networks":"Tún gbogbo nẹ́tíwọ́ọ̀kì ṣe",
      "ARFTECH SERVICE CENTRE":"IṢẸ́ ARFTECH","Choose a category":"Yan ẹ̀ka kan","Search services":"Wá àwọn iṣẹ́",
      "Airtime":"Kírẹ́dí fóònù","Data bundles":"Àpò dátà","Unique Store":"Ṣọ́ọ̀bù Unique","Unique Services":"Àwọn Iṣẹ́ Unique",
      "Your profile":"Profaili rẹ","Country code":"Kóòdù orílẹ̀-èdè","Preferred currency":"Owó tí o fẹ́ràn",
      "Save profile":"Fi profaili pamọ́","Sign out":"Jáde","Cancel":"Fagilé","Available balance":"Owó tó wà","Add to cart":"Fi kún ọjà kún","View cart":"Wo kẹ̀kẹ́ ọjà","Checkout":"Parí ríra ọjà","Continue shopping":"Tẹ̀síwájú ríra ọjà","Your cart":"Kẹ̀kẹ́ ọjà rẹ","Shopping cart":"Kẹ̀kẹ́ ọjà","Order summary":"Àkótán àṣẹ ọjà","Subtotal":"Àpapọ̀ kékeré","Delivery":"Ìfijiṣẹ́","Delivery fee":"Owó ìfijiṣẹ́","Total":"Àpapọ̀","Place order":"Fi àṣẹ ọjà sílẹ̀","Pay now":"Sanwó báyìí","Payment method":"Ọ̀nà ìsanwó","Pay with Paystack":"Sanwó pẹ̀lú Paystack","Pay with ARFTECH Wallet":"Sanwó pẹ̀lú àpamọ́ ARFTECH","Free delivery":"Ìfijiṣẹ́ ọ̀fẹ́","Normal delivery":"Ìfijiṣẹ́ déédéé","Fast delivery":"Ìfijiṣẹ́ kíákíá","Update your shipping details":"Ṣàtúnṣe àlàyé ìfijiṣẹ́ rẹ","Edit delivery address":"Ṣàtúnṣe àdírẹ́sì ìfijiṣẹ́","Delivery address":"Àdírẹ́sì ìfijiṣẹ́","State":"Ìpínlẹ̀","Local government area":"Agbègbè ìjọba ìbílẹ̀","Select state":"Yan ìpínlẹ̀","Select local government area":"Yan agbègbè ìjọba ìbílẹ̀","Search products":"Wá àwọn ọjà","Product details":"Àlàyé ọjà","Read more":"Ka sí i","Make enquiry":"Ṣe ìbéèrè","Add money":"Fi owó kún un","Transaction history":"Ìtàn àwọn ìṣòwò","Recent transactions":"Àwọn ìṣòwò àìpẹ́","Service":"Iṣẹ́","Data":"Dátà","Confirm":"Jẹ́rìí","Back":"Padà","Close":"Pa","Loading...":"Ó ń gbé wọlé...","No products found":"A kò rí ọjà kankan","In stock":"Ó wà ní ọjà","Out of stock":"Kò sí ní ọjà","Quantity":"Iye","Apply":"Lò ó","Save changes":"Fi àwọn àyípadà pamọ́",
      "ARFTECH home":"Ojú-ìlé ARFTECH",
      "ARFTECH emblem":"Àmì ARFTECH",
      "Open navigation":"Ṣí àkójọ ìtọ́sọ́nà",
      "Close navigation":"Pa àkójọ ìtọ́sọ́nà",
      "Return to ARFTECH home":"Padà sí ojú-ìlé ARFTECH",
      "ARFTECH featured announcements":"Àwọn ìkéde pàtàkì ARFTECH",
      "Promotional slider controls":"Àwọn ìṣàkóso àwòrán ìpolówó",
      "Previous slide":"Àwòrán tó ṣáájú",
      "Choose a featured slide":"Yan àwòrán pàtàkì",
      "Show slide 1":"Fi àwòrán 1 hàn",
      "Show slide 2":"Fi àwòrán 2 hàn",
      "Show slide 3":"Fi àwòrán 3 hàn",
      "Next slide":"Àwòrán tó kàn",
      "Pause automatic sliding":"Dá ìyípadà àwòrán aládàáṣiṣẹ́ dúró",
      "Enquire about software and digital platforms":"Béèrè nípa sọ́fítíwè àti àwọn pèpéle oní-nọ́ńbà",
      "Catalogue search, categories and recommendations":"Ìwárí àkójọ ọjà, ẹ̀ka àti ìmọ̀ràn",
      "Search the product catalogue":"Wá nínú àkójọ ọjà",
      "Search products, brands or solutions…":"Wá ọjà, àmì ọjà tàbí ojútùú…",
      "Search products, brands or solutions":"Wá ọjà, àmì ọjà tàbí ojútùú",
      "Product categories":"Àwọn ẹ̀ka ọjà",
      "Sort products":"Tò àwọn ọjà",
      "Selected item or what you need":"Ọjà tí a yàn tàbí ohun tí o nílò",
      "Add specifications or any helpful details":"Fi àlàyé ìmọ̀ ẹ̀rọ tàbí ìsọfúnni tó wúlò kún un",
      "Your name":"Orúkọ rẹ",
      "At least 8 characters":"Ó kéré tán lẹ́tà 8",
      "Enter code":"Tẹ kóòdù sí i",
      "Open your customer profile to view or update your details":"Ṣí profaili oníbàárà rẹ láti wo tàbí ṣàtúnṣe àlàyé rẹ",
      "Your intelligent wallet":"Àpamọ́ owó ọlọ́gbọ́n rẹ",
      "Financial and account overview":"Àkótán owó àti àkọọ́lẹ̀",
      "Back to networks":"Padà sí àwọn nẹ́tíwọ́ọ̀kì",
      "Airtime amount":"Iye kírẹ́dí fóònù",
      "Close service centre":"Pa ilé iṣẹ́ náà",
      "Try airtime, data or store":"Gbìyànjú kírẹ́dí, dátà tàbí ṣọ́ọ̀bù",
      "Close profile":"Pa profaili",
      "Customer dashboard":"Pẹpẹ àkóso oníbàárà"
    },
    ig: {
      "Skip to main content":"Gaa na isi ọdịnaya","Building practical technology for a connected world":"Iwulite teknụzụ bara uru maka ụwa jikọtara ọnụ",
      "About":"Maka anyị","Solutions":"Ngwọta","Our approach":"Ụzọ anyị","Industries":"Ngalaba ọrụ","Let's talk":"Ka anyị kparịta",
      "PRODUCTS • EQUIPMENT • SOLUTIONS":"NGWONGWO • NGWA ỌRỤ • NGWETA","Discover the":"Chọpụta","right solution.":"ngwọta kwesịrị ekwesị.",
      "Browse the collection":"Lelee ngwongwo","EXPLORE. FIND. CONNECT.":"CHỌỌ. CHỌTA. JIKỌTA.","THE ARFTECH COLLECTION":"NCHỊKỌTA ARFTECH",
      "Find what you":"Chọta ihe ị","need.":"chọrọ.","Clear":"Hichapụ","All categories":"Ụdị niile","Sort":"Hazie",
      "Recommended":"Nke akwadoro","Newest":"Ndị kacha ọhụrụ","Price: low to high":"Ọnụahịa: obere ruo nnukwu","Price: high to low":"Ọnụahịa: nnukwu ruo obere","Name":"Aha",
      "DIRECT ENQUIRY":"AJỤJỤ KWA ỌRỤ","Send an enquiry":"Zipu ajụjụ","Full name":"Aha zuru ezu","Phone number":"Nọmba ekwentị","Email address":"Adreesị ozi-e",
      "Product or service":"Ngwaahịa ma ọ bụ ọrụ","How can we help?":"Kedu ka anyị ga-esi nyere gị aka?","Select an enquiry type":"Họrọ ụdị ajụjụ","Request a quotation":"Rịọ ọnụahịa",
      "Check availability":"Lelee ma ọ dị","Urgent request":"Ajụjụ ngwa ngwa","Additional details":"Nkọwa ndị ọzọ","Submit enquiry":"Zipu ajụjụ",
      "Your account.":"Akaụntụ gị.","Your connected services.":"Ọrụ ndị jikọtara gị.","Try again":"Nwaa ọzọ",
      "Password":"Okwuntughe","Sign in":"Banye","Create account":"Mepụta akaụntụ","Verify your email":"Kwenye ozi-e gị",
      "Verification code":"Koodu nkwenye","Verify email":"Kwenye ozi-e","Resend code":"Zipughachi koodu",
      "Reset your password":"Tọgharịa okwuntughe gị","New password":"Okwuntughe ọhụrụ","Save new password":"Chekwaa okwuntughe ọhụrụ",
      "Forgot password?":"Ị chefuru okwuntughe?","Continue with Google":"Gaa n'ihu na Google","Welcome back,":"Nnọọ ọzọ,",
      "View or update your profile":"Lelee ma ọ bụ melite profaịlụ gị","YOUR ACCOUNT AT A GLANCE":"NCHỊKỌTA AKAỤNTỤ GỊ",
      "Available wallet balance":"Ego dị na obere akpa","Wallet activity":"Ọrụ obere akpa","Buy mobile airtime":"Zụta kredit ekwentị",
      "Buy mobile data":"Zụta data ekwentị","Recipient phone number":"Nọmba ekwentị onye nnata","Refresh all networks":"Melite netwọkụ niile",
      "ARFTECH SERVICE CENTRE":"ETITI ỌRỤ ARFTECH","Choose a category":"Họrọ ụdị","Search services":"Chọọ ọrụ",
      "Airtime":"Kredit ekwentị","Data bundles":"Ngwugwu data","Unique Store":"Ụlọ ahịa Unique","Unique Services":"Ọrụ Unique",
      "Your profile":"Profaịlụ gị","Country code":"Koodu obodo","Preferred currency":"Ego ị họọrọ",
      "Save profile":"Chekwaa profaịlụ","Sign out":"Pụọ","Cancel":"Kagbuo","Available balance":"Ego dị","Add to cart":"Tinye na nkata ịzụ ahịa","View cart":"Lee nkata ịzụ ahịa","Checkout":"Mechaa ịzụ ahịa","Continue shopping":"Gaa n'ihu n'ịzụ ahịa","Your cart":"Nkata ịzụ ahịa gị","Shopping cart":"Nkata ịzụ ahịa","Order summary":"Nchịkọta iwu ịzụ ahịa","Subtotal":"Ngụkọta obere","Delivery":"Nnyefe","Delivery fee":"Ego nnyefe","Total":"Ngụkọta","Place order":"Nyefee iwu ịzụ ahịa","Pay now":"Kwụọ ụgwọ ugbu a","Payment method":"Ụzọ ịkwụ ụgwọ","Pay with Paystack":"Kwụọ ụgwọ site na Paystack","Pay with ARFTECH Wallet":"Kwụọ ụgwọ site na obere akpa ARFTECH","Free delivery":"Nnyefe efu","Normal delivery":"Nnyefe nkịtị","Fast delivery":"Nnyefe ngwa ngwa","Update your shipping details":"Melite nkọwa nnyefe gị","Edit delivery address":"Dezie adreesị nnyefe","Delivery address":"Adreesị nnyefe","State":"Steeti","Local government area":"Mpaghara ọchịchị ime obodo","Select state":"Họrọ steeti","Select local government area":"Họrọ mpaghara ọchịchị ime obodo","Search products":"Chọọ ngwaahịa","Product details":"Nkọwa ngwaahịa","Read more":"Gụkwuo","Make enquiry":"Jụọ ajụjụ","Add money":"Tinye ego","Transaction history":"Akụkọ azụmahịa","Recent transactions":"Azụmahịa ndị gara aga","Service":"Ọrụ","Data":"Data","Confirm":"Kwenye","Back":"Laghachi","Close":"Mechie","Loading...":"Na-ebu...","No products found":"Ahụghị ngwaahịa ọ bụla","In stock":"Ọ dị n'ụlọ ahịa","Out of stock":"Ọ gwụla","Quantity":"Ọnụọgụ","Apply":"Tinye n'ọrụ","Save changes":"Chekwaa mgbanwe",
      "ARFTECH home":"Ụlọ mbụ ARFTECH",
      "ARFTECH emblem":"Akara ARFTECH",
      "Open navigation":"Mepee menu ụzọ",
      "Close navigation":"Mechie menu ụzọ",
      "Return to ARFTECH home":"Laghachi n'ụlọ mbụ ARFTECH",
      "ARFTECH featured announcements":"Ọkwa pụrụ iche ARFTECH",
      "Promotional slider controls":"Njikwa ihe ngosi mgbasa ozi",
      "Previous slide":"Ihe ngosi gara aga",
      "Choose a featured slide":"Họrọ ihe ngosi pụrụ iche",
      "Show slide 1":"Gosi ihe ngosi 1",
      "Show slide 2":"Gosi ihe ngosi 2",
      "Show slide 3":"Gosi ihe ngosi 3",
      "Next slide":"Ihe ngosi na-esote",
      "Pause automatic sliding":"Kwụsị mgbanwe ihe ngosi akpaaka",
      "Enquire about software and digital platforms":"Jụọ maka sọftụwia na ikpo okwu dijitalụ",
      "Catalogue search, categories and recommendations":"Nchọ katalọgụ, ụdị na ndụmọdụ",
      "Search the product catalogue":"Chọọ n'ime katalọgụ ngwaahịa",
      "Search products, brands or solutions…":"Chọọ ngwaahịa, akara azụmahịa ma ọ bụ ngwọta…",
      "Search products, brands or solutions":"Chọọ ngwaahịa, akara azụmahịa ma ọ bụ ngwọta",
      "Product categories":"Ụdị ngwaahịa",
      "Sort products":"Hazie ngwaahịa",
      "Selected item or what you need":"Ngwaahịa ahọpụtara ma ọ bụ ihe ịchọrọ",
      "Add specifications or any helpful details":"Tinye nkọwa teknụzụ ma ọ bụ ozi bara uru",
      "Your name":"Aha gị",
      "At least 8 characters":"Opekempe mkpụrụedemede 8",
      "Enter code":"Tinye koodu",
      "Open your customer profile to view or update your details":"Mepee profaịlụ onye ahịa gị ka ịlele ma ọ bụ melite nkọwa gị",
      "Your intelligent wallet":"Akpa ego amamihe gị",
      "Financial and account overview":"Nchịkọta ego na akaụntụ",
      "Back to networks":"Laghachi na netwọkụ",
      "Airtime amount":"Ego airtime",
      "Close service centre":"Mechie ebe ọrụ",
      "Try airtime, data or store":"Nwalee airtime, data ma ọ bụ ụlọ ahịa",
      "Close profile":"Mechie profaịlụ",
      "Customer dashboard":"Dashboard onye ahịa"
    },
    ar: {
      "Skip to main content":"انتقل إلى المحتوى الرئيسي","Building practical technology for a connected world":"نبني تقنيات عملية لعالم مترابط",
      "About":"من نحن","Solutions":"الحلول","Our approach":"نهجنا","Industries":"القطاعات","Let's talk":"لنتحدث",
      "PRODUCTS • EQUIPMENT • SOLUTIONS":"منتجات • معدات • حلول","Discover the":"اكتشف","right solution.":"الحل المناسب.",
      "Browse the collection":"تصفح المجموعة","EXPLORE. FIND. CONNECT.":"استكشف. اعثر. تواصل.","THE ARFTECH COLLECTION":"مجموعة ARFTECH",
      "Find what you":"اعثر على ما","need.":"تحتاج إليه.","Clear":"مسح","All categories":"كل الفئات","Sort":"ترتيب",
      "Recommended":"موصى به","Newest":"الأحدث","Price: low to high":"السعر: من الأقل إلى الأعلى","Price: high to low":"السعر: من الأعلى إلى الأقل","Name":"الاسم",
      "DIRECT ENQUIRY":"استفسار مباشر","Send an enquiry":"إرسال استفسار","Full name":"الاسم الكامل","Phone number":"رقم الهاتف","Email address":"عنوان البريد الإلكتروني",
      "Product or service":"المنتج أو الخدمة","How can we help?":"كيف يمكننا مساعدتك؟","Select an enquiry type":"اختر نوع الاستفسار","Request a quotation":"طلب عرض سعر",
      "Check availability":"التحقق من التوفر","Arrange a booking or demonstration":"ترتيب حجز أو عرض توضيحي","Urgent request":"طلب عاجل",
      "Request advice or consultation":"طلب مشورة أو استشارة","Discuss a business requirement":"مناقشة متطلبات العمل","Additional details":"تفاصيل إضافية","Submit enquiry":"إرسال الاستفسار",
      "Your account.":"حسابك.","Your connected services.":"خدماتك المتصلة.","Try again":"حاول مرة أخرى",
      "Password":"كلمة المرور","Sign in":"تسجيل الدخول","Create account":"إنشاء حساب","Verify your email":"تحقق من بريدك الإلكتروني",
      "Verification code":"رمز التحقق","Verify email":"تأكيد البريد الإلكتروني","Resend code":"إعادة إرسال الرمز",
      "Reset your password":"إعادة تعيين كلمة المرور","New password":"كلمة مرور جديدة","Save new password":"حفظ كلمة المرور الجديدة",
      "Forgot password?":"هل نسيت كلمة المرور؟","Continue with Google":"المتابعة باستخدام Google","Welcome back,":"مرحباً بعودتك،",
      "View or update your profile":"عرض ملفك الشخصي أو تحديثه","YOUR ACCOUNT AT A GLANCE":"نظرة عامة على حسابك",
      "Available wallet balance":"رصيد المحفظة المتاح","Wallet activity":"نشاط المحفظة","Buy mobile airtime":"شراء رصيد الهاتف",
      "Buy mobile data":"شراء بيانات الهاتف","Recipient phone number":"رقم هاتف المستلم","Refresh all networks":"تحديث جميع الشبكات",
      "ARFTECH SERVICE CENTRE":"مركز خدمات ARFTECH","Choose a category":"اختر فئة","Search services":"البحث عن الخدمات",
      "Airtime":"رصيد الهاتف","Data bundles":"باقات البيانات","Unique Store":"متجر Unique","Unique Services":"خدمات Unique",
      "Your profile":"ملفك الشخصي","Country code":"رمز الدولة","Preferred currency":"العملة المفضلة",
      "Save profile":"حفظ الملف الشخصي","Sign out":"تسجيل الخروج","Cancel":"إلغاء","Available balance":"الرصيد المتاح","Add to cart":"أضف إلى السلة","View cart":"عرض السلة","Checkout":"إتمام الشراء","Continue shopping":"مواصلة التسوق","Your cart":"سلتك","Shopping cart":"سلة التسوق","Order summary":"ملخص الطلب","Subtotal":"المجموع الفرعي","Delivery":"التوصيل","Delivery fee":"رسوم التوصيل","Total":"الإجمالي","Place order":"تأكيد الطلب","Pay now":"ادفع الآن","Payment method":"طريقة الدفع","Pay with Paystack":"الدفع عبر Paystack","Pay with ARFTECH Wallet":"الدفع بمحفظة ARFTECH","Free delivery":"توصيل مجاني","Normal delivery":"توصيل عادي","Fast delivery":"توصيل سريع","Update your shipping details":"تحديث بيانات التوصيل","Edit delivery address":"تعديل عنوان التوصيل","Delivery address":"عنوان التوصيل","State":"الولاية","Local government area":"منطقة الحكومة المحلية","Select state":"اختر الولاية","Select local government area":"اختر منطقة الحكومة المحلية","Search products":"البحث عن المنتجات","Product details":"تفاصيل المنتج","Read more":"اقرأ المزيد","Make enquiry":"إرسال استفسار","Add money":"إضافة أموال","Transaction history":"سجل المعاملات","Recent transactions":"المعاملات الأخيرة","Service":"الخدمة","Data":"البيانات","Confirm":"تأكيد","Back":"رجوع","Close":"إغلاق","Loading...":"جارٍ التحميل...","No products found":"لم يتم العثور على منتجات","In stock":"متوفر","Out of stock":"غير متوفر","Quantity":"الكمية","Apply":"تطبيق","Save changes":"حفظ التغييرات",
      "ARFTECH home":"الصفحة الرئيسية لـ ARFTECH",
      "ARFTECH emblem":"شعار ARFTECH",
      "Open navigation":"فتح قائمة التنقل",
      "Close navigation":"إغلاق قائمة التنقل",
      "Return to ARFTECH home":"العودة إلى الصفحة الرئيسية لـ ARFTECH",
      "ARFTECH featured announcements":"إعلانات ARFTECH المميزة",
      "Promotional slider controls":"عناصر التحكم في العروض الترويجية",
      "Previous slide":"الشريحة السابقة",
      "Choose a featured slide":"اختر شريحة مميزة",
      "Show slide 1":"عرض الشريحة 1",
      "Show slide 2":"عرض الشريحة 2",
      "Show slide 3":"عرض الشريحة 3",
      "Next slide":"الشريحة التالية",
      "Pause automatic sliding":"إيقاف التمرير التلقائي مؤقتاً",
      "Enquire about software and digital platforms":"استفسر عن البرمجيات والمنصات الرقمية",
      "Catalogue search, categories and recommendations":"البحث في الكتالوج والفئات والتوصيات",
      "Search the product catalogue":"البحث في كتالوج المنتجات",
      "Search products, brands or solutions…":"ابحث عن المنتجات أو العلامات التجارية أو الحلول…",
      "Search products, brands or solutions":"ابحث عن المنتجات أو العلامات التجارية أو الحلول",
      "Product categories":"فئات المنتجات",
      "Sort products":"ترتيب المنتجات",
      "Selected item or what you need":"العنصر المحدد أو ما تحتاج إليه",
      "Add specifications or any helpful details":"أضف المواصفات أو أي تفاصيل مفيدة",
      "Your name":"اسمك",
      "At least 8 characters":"8 أحرف على الأقل",
      "Enter code":"أدخل الرمز",
      "Open your customer profile to view or update your details":"افتح ملف العميل لعرض بياناتك أو تحديثها",
      "Your intelligent wallet":"محفظتك الذكية",
      "Financial and account overview":"نظرة عامة على الحساب والأمور المالية",
      "Back to networks":"العودة إلى الشبكات",
      "Airtime amount":"مبلغ رصيد الهاتف",
      "Close service centre":"إغلاق مركز الخدمات",
      "Try airtime, data or store":"جرّب رصيد الهاتف أو البيانات أو المتجر",
      "Close profile":"إغلاق الملف الشخصي",
      "Customer dashboard":"لوحة تحكم العميل"
    }
  };

  // Exact runtime labels observed in Store checkout and wallet scripts.
  Object.assign(translations.fr, {
    "Home":"Accueil",
    "About ARFTECH":"À propos d’ARFTECH",
    "Our approach":"Notre approche",
    "Services":"Services",
    "Contact":"Contact",
    "Quick links":"Liens rapides",
    "Open navigation":"Ouvrir la navigation",
    "Close navigation":"Fermer la navigation",
    "Technology for what comes next.":"La technologie pour la suite.",
    "Designed with purpose. Built for possibility.":"Conçu avec intention. Bâti pour ouvrir des possibilités.",
    "WHO WE ARE":"QUI NOUS SOMMES",
    "WHAT WE DO":"CE QUE NOUS FAISONS",
    "GET IN TOUCH":"CONTACTEZ-NOUS",
    "Home":"Accueil",
    "Update your shipping address":"Mettre à jour votre adresse de livraison","Cart (0)":"Panier (0)","Open shopping cart":"Ouvrir le panier","Close checkout":"Fermer le paiement","Cancel Wallet payment":"Annuler le paiement par portefeuille","ARFTECH customer wallet":"Portefeuille client ARFTECH","Customer":"Client","Balance unavailable":"Solde indisponible","Sign in to your ARFTECH account to access your wallet.":"Connectez-vous à votre compte ARFTECH pour accéder à votre portefeuille.","The secure sign-in service is taking too long to load.":"Le service de connexion sécurisée met trop de temps à se charger.","Wallet service is temporarily unavailable.":"Le service de portefeuille est temporairement indisponible."
  });
  Object.assign(translations.ha, {
    "Home":"Gida",
    "About ARFTECH":"Game da ARFTECH",
    "Our approach":"Hanyarmu",
    "Services":"Ayyuka",
    "Contact":"Tuntuɓe mu",
    "Quick links":"Hanyoyi masu sauri",
    "Open navigation":"Buɗe menu",
    "Close navigation":"Rufe menu",
    "Technology for what comes next.":"Fasaha don abin da ke gaba.",
    "Designed with purpose. Built for possibility.":"An tsara da manufa. An gina don dama.",
    "WHO WE ARE":"SU WAYE MU",
    "WHAT WE DO":"ABIN DA MUKE YI",
    "GET IN TOUCH":"TUNTUƁE MU",
    "Home":"Gida",
    "Update your shipping address":"Sabunta adireshin isarwa","Cart (0)":"Keken sayayya (0)","Open shopping cart":"Buɗe keken sayayya","Close checkout":"Rufe biyan kuɗi","Cancel Wallet payment":"Soke biyan kuɗin walat","ARFTECH customer wallet":"Walat ɗin abokin ciniki na ARFTECH","Customer":"Abokin ciniki","Balance unavailable":"Ba a samun bayanin kuɗi","Sign in to your ARFTECH account to access your wallet.":"Shiga asusun ARFTECH ɗinka domin amfani da walat ɗinka.","The secure sign-in service is taking too long to load.":"Hanyar shiga mai tsaro tana ɗaukar lokaci kafin ta buɗe.","Wallet service is temporarily unavailable.":"Ba a samun sabis ɗin walat na ɗan lokaci."
  });
  Object.assign(translations.yo, {
    "Home":"Ilé",
    "About ARFTECH":"Nípa ARFTECH",
    "Our approach":"Ọ̀nà iṣẹ́ wa",
    "Services":"Àwọn iṣẹ́",
    "Contact":"Kàn sí wa",
    "Quick links":"Àwọn ọ̀nà kíákíá",
    "Open navigation":"Ṣí àkójọ ìtọ́sọ́nà",
    "Close navigation":"Pa àkójọ ìtọ́sọ́nà",
    "Technology for what comes next.":"Ìmọ̀ ẹ̀rọ fún ọjọ́ iwájú.",
    "Designed with purpose. Built for possibility.":"A ṣe pẹ̀lú ète. A kọ́ fún àǹfààní.",
    "WHO WE ARE":"TA A JẸ́",
    "WHAT WE DO":"OHUN TÍ A Ń ṢE",
    "GET IN TOUCH":"KÀN SÍ WA",
    "Home":"Ilé",
    "Update your shipping address":"Ṣe àtúnṣe àdírẹ́sì ìfijiṣẹ́ rẹ","Cart (0)":"Apò ọjà (0)","Open shopping cart":"Ṣí apò ọjà","Close checkout":"Pa ìsanwó dé","Cancel Wallet payment":"Fagilé ìsanwó Wallet","ARFTECH customer wallet":"Apò owó oníbàárà ARFTECH","Customer":"Oníbàárà","Balance unavailable":"A kò rí ìwọ̀ntúnwọ̀nsì owó","Sign in to your ARFTECH account to access your wallet.":"Wọlé sí àkọọ́lẹ̀ ARFTECH rẹ láti lo apò owó rẹ.","The secure sign-in service is taking too long to load.":"Iṣẹ́ ìwọlé tó ní ààbò ń pẹ́ láti ṣí.","Wallet service is temporarily unavailable.":"Iṣẹ́ apò owó kò sí fún ìgbà díẹ̀."
  });
  Object.assign(translations.ig, {
    "Home":"Ụlọ",
    "About ARFTECH":"Maka ARFTECH",
    "Our approach":"Ụzọ anyị",
    "Services":"Ọrụ",
    "Contact":"Kpọtụrụ anyị",
    "Quick links":"Njikọ ngwa ngwa",
    "Open navigation":"Mepee menu",
    "Close navigation":"Mechie menu",
    "Technology for what comes next.":"Teknụzụ maka ihe na-abịa.",
    "Designed with purpose. Built for possibility.":"E mere ya na ebumnuche. Ewuru ya maka ohere.",
    "WHO WE ARE":"NDỊ ANYỊ BỤ",
    "WHAT WE DO":"IHE ANYỊ NA-EME",
    "GET IN TOUCH":"KPỌTỤRỤ ANYỊ",
    "Home":"Ụlọ",
    "Update your shipping address":"Melite adreesị nnyefe gị","Cart (0)":"Akpa ịzụ ahịa (0)","Open shopping cart":"Mepee akpa ịzụ ahịa","Close checkout":"Mechie ịkwụ ụgwọ","Cancel Wallet payment":"Kagbuo ịkwụ ụgwọ Wallet","ARFTECH customer wallet":"Akpa ego ndị ahịa ARFTECH","Customer":"Onye ahịa","Balance unavailable":"Enweghị ike ịhụ ego dị","Sign in to your ARFTECH account to access your wallet.":"Banye na akaụntụ ARFTECH gị iji nweta akpa ego gị.","The secure sign-in service is taking too long to load.":"Ọrụ nbanye echekwara na-ewe ogologo oge imepe.","Wallet service is temporarily unavailable.":"Ọrụ akpa ego adịghị nwa oge."
  });
  Object.assign(translations.ar, {
    "Home":"الرئيسية",
    "About ARFTECH":"نبذة عن ARFTECH",
    "Our approach":"نهجنا",
    "Services":"الخدمات",
    "Contact":"اتصل بنا",
    "Quick links":"روابط سريعة",
    "Open navigation":"فتح القائمة",
    "Close navigation":"إغلاق القائمة",
    "Technology for what comes next.":"تقنية لما هو قادم.",
    "Designed with purpose. Built for possibility.":"صُمم بهدف وبُني لفتح آفاق الإمكانات.",
    "WHO WE ARE":"من نحن",
    "WHAT WE DO":"ماذا نقدم",
    "GET IN TOUCH":"تواصل معنا",
    "Home":"الرئيسية",
    "Update your shipping address":"حدّث عنوان التوصيل","Cart (0)":"السلة (0)","Open shopping cart":"افتح سلة التسوق","Close checkout":"إغلاق الدفع","Cancel Wallet payment":"إلغاء الدفع بالمحفظة","ARFTECH customer wallet":"محفظة عملاء ARFTECH","Customer":"العميل","Balance unavailable":"الرصيد غير متاح","Sign in to your ARFTECH account to access your wallet.":"سجّل الدخول إلى حساب ARFTECH للوصول إلى محفظتك.","The secure sign-in service is taking too long to load.":"تستغرق خدمة تسجيل الدخول الآمن وقتًا طويلًا للتحميل.","Wallet service is temporarily unavailable.":"خدمة المحفظة غير متاحة مؤقتًا."
  });

  // Shared corporate navigation and page-level interface phrases.
  Object.assign(translations.fr, {
    "Home":"Accueil","About ARFTECH":"À propos d’ARFTECH","Our approach":"Notre approche","Services":"Services",
    "Contact":"Contact","Quick links":"Liens rapides","Open navigation":"Ouvrir la navigation","Close navigation":"Fermer la navigation",
    "Technology for what comes next.":"La technologie pour préparer l’avenir.","Designed with purpose. Built for possibility.":"Conçu avec un objectif. Bâti pour ouvrir des possibilités.",
    "WHO WE ARE":"QUI NOUS SOMMES","WHAT WE DO":"CE QUE NOUS FAISONS","GET IN TOUCH":"CONTACTEZ-NOUS",
    "A PRACTICAL DELIVERY FRAMEWORK":"UN CADRE DE RÉALISATION PRATIQUE","HAVE A PROJECT IN MIND?":"UN PROJET EN TÊTE ?"
  });
  Object.assign(translations.ha, {
    "Home":"Gida","About ARFTECH":"Game da ARFTECH","Our approach":"Hanyarmu","Services":"Ayyuka",
    "Contact":"Tuntuɓe mu","Quick links":"Hanyoyi masu sauri","Open navigation":"Buɗe menu","Close navigation":"Rufe menu",
    "Technology for what comes next.":"Fasaha don abin da ke gaba.","Designed with purpose. Built for possibility.":"An tsara da manufa. An gina don dama.",
    "WHO WE ARE":"SU WAYE MU","WHAT WE DO":"ABIN DA MUKE YI","GET IN TOUCH":"TUNTUƁE MU",
    "A PRACTICAL DELIVERY FRAMEWORK":"TSARIN AIWATARWA MAI AMFANI","HAVE A PROJECT IN MIND?":"KANA DA SHIRIN AIKI?"
  });
  Object.assign(translations.yo, {
    "Home":"Ilé","About ARFTECH":"Nípa ARFTECH","Our approach":"Ọ̀nà iṣẹ́ wa","Services":"Àwọn iṣẹ́",
    "Contact":"Kàn sí wa","Quick links":"Àwọn ọ̀nà kíákíá","Open navigation":"Ṣí àkójọ ìtọ́sọ́nà","Close navigation":"Pa àkójọ ìtọ́sọ́nà",
    "Technology for what comes next.":"Ìmọ̀ ẹ̀rọ fún ọjọ́ iwájú.","Designed with purpose. Built for possibility.":"A ṣe é pẹ̀lú ète. A kọ́ ọ fún àǹfààní.",
    "WHO WE ARE":"TA NI WA","WHAT WE DO":"OHUN TÍ A Ń ṢE","GET IN TOUCH":"KÀN SÍ WA",
    "A PRACTICAL DELIVERY FRAMEWORK":"ÈTÒ ÌṢẸ́ TÓ WÚLÒ","HAVE A PROJECT IN MIND?":"ṢÉ O NI ÈRÒ IṢẸ́ KAN?"
  });
  Object.assign(translations.ig, {
    "Home":"Ụlọ","About ARFTECH":"Maka ARFTECH","Our approach":"Ụzọ anyị","Services":"Ọrụ",
    "Contact":"Kpọtụrụ anyị","Quick links":"Njikọ ngwa ngwa","Open navigation":"Mepee ụzọ igodo","Close navigation":"Mechie ụzọ igodo",
    "Technology for what comes next.":"Teknụzụ maka ihe na-abịa n'ihu.","Designed with purpose. Built for possibility.":"E ji ebumnuche hazie ya. E wuru ya maka ohere.",
    "WHO WE ARE":"NDỊ ANYỊ BỤ","WHAT WE DO":"IHE ANYỊ NA-EME","GET IN TOUCH":"KPỌỤRỤ ANYỊ",
    "A PRACTICAL DELIVERY FRAMEWORK":"USORO ARỤỌRỤ BARA URU","HAVE A PROJECT IN MIND?":"Ị NWEELA ATỤMATỤ ỌRỤ?"
  });
  Object.assign(translations.ar, {
    "Home":"الرئيسية","About ARFTECH":"نبذة عن ARFTECH","Our approach":"نهجنا","Services":"الخدمات",
    "Contact":"اتصل بنا","Quick links":"روابط سريعة","Open navigation":"فتح قائمة التنقل","Close navigation":"إغلاق قائمة التنقل",
    "Technology for what comes next.":"تقنية لما هو قادم.","Designed with purpose. Built for possibility.":"صُمم بهدف وبُني لفتح آفاق جديدة.",
    "WHO WE ARE":"من نحن","WHAT WE DO":"ماذا نقدم","GET IN TOUCH":"تواصل معنا",
    "A PRACTICAL DELIVERY FRAMEWORK":"منهج عملي للتنفيذ","HAVE A PROJECT IN MIND?":"هل لديك مشروع في ذهنك؟"
  });


  // Critical live checkout, address, wallet and account feedback.
  Object.assign(translations.fr, {
    "Your saved address is ready. Make any changes and save.": "Votre adresse enregistrée est prête. Modifiez-la si nécessaire, puis enregistrez.",
    "We could not load your saved address. You can still enter a new address.": "Impossible de charger votre adresse enregistrée. Vous pouvez toujours saisir une nouvelle adresse.",
    "Saving your address securely…": "Enregistrement sécurisé de votre adresse…",
    "Your shipping address is saved and ready for checkout.": "Votre adresse de livraison est enregistrée et prête pour le paiement.",
    "We could not save your address. Please try again.": "Impossible d’enregistrer votre adresse. Veuillez réessayer.",
    "Your cart is empty. Add products from the catalogue.": "Votre panier est vide. Ajoutez des produits depuis le catalogue.",
    "Checking free-delivery eligibility and calculating any delivery charge…": "Vérification de l’éligibilité à la livraison gratuite et calcul des frais éventuels…",
    "Delivery quote calculated. Review the amount and accept before payment.": "Le devis de livraison est calculé. Vérifiez le montant et acceptez-le avant le paiement.",
    "Automatic delivery pricing is unavailable. No payment was taken.": "Le calcul automatique des frais de livraison est indisponible. Aucun paiement n’a été effectué.",
    "Your order is already prepared. Complete or allow that checkout to expire before changing the cart.": "Votre commande est déjà préparée. Terminez ce paiement ou laissez-le expirer avant de modifier le panier.",
    "We could not confirm the payment yet. Do not pay again; check this same order again shortly.": "Nous n’avons pas encore pu confirmer le paiement. Ne payez pas à nouveau ; vérifiez cette même commande dans quelques instants.",
    "A confirmed ARFTECH Wallet payment receipt was not found for this order.": "Aucun reçu de paiement confirmé par le portefeuille ARFTECH n’a été trouvé pour cette commande.",
    "Wallet service is temporarily unavailable.": "Le service de portefeuille est temporairement indisponible.",
    "Preparing your secure Paystack checkout…": "Préparation de votre paiement Paystack sécurisé…",
    "Wallet funding could not be started.": "Le rechargement du portefeuille n’a pas pu démarrer.",
    "Your profile has been saved.": "Votre profil a été enregistré.",
    "Profile could not be saved.": "Le profil n’a pas pu être enregistré.",
    "Your account was created. Enter the verification code sent to your email.": "Votre compte a été créé. Saisissez le code de vérification envoyé à votre adresse e-mail.",
    "Signed in successfully.": "Connexion réussie.",
  });
  Object.assign(translations.ha, {
    "Your saved address is ready. Make any changes and save.": "An shirya adireshin da ka ajiye. Yi gyara idan ya cancanta, sannan ka adana.",
    "We could not load your saved address. You can still enter a new address.": "Ba mu iya loda adireshin da ka ajiye ba. Har yanzu za ka iya shigar da sabon adireshi.",
    "Saving your address securely…": "Ana adana adireshinka cikin tsaro…",
    "Your shipping address is saved and ready for checkout.": "An ajiye adireshin isarwarka kuma ya shirya don kammala sayayya.",
    "We could not save your address. Please try again.": "Ba mu iya adana adireshinka ba. Da fatan sake gwadawa.",
    "Your cart is empty. Add products from the catalogue.": "Keken sayayyarka babu komai. Ƙara kaya daga kundin kaya.",
    "Checking free-delivery eligibility and calculating any delivery charge…": "Ana duba cancantar isarwa kyauta da lissafin kuɗin isarwa idan akwai…",
    "Delivery quote calculated. Review the amount and accept before payment.": "An lissafa kuɗin isarwa. Duba adadin kuma amince kafin biya.",
    "Automatic delivery pricing is unavailable. No payment was taken.": "Ba a samu lissafin kuɗin isarwa ta atomatik ba. Ba a karɓi kuɗi ba.",
    "Your order is already prepared. Complete or allow that checkout to expire before changing the cart.": "An riga an shirya odarka. Kammala biya ko jira ta ƙare kafin ka canza keken sayayya.",
    "We could not confirm the payment yet. Do not pay again; check this same order again shortly.": "Ba mu tabbatar da biyan ba tukuna. Kada ka sake biya; sake duba wannan odar nan ba da jimawa ba.",
    "A confirmed ARFTECH Wallet payment receipt was not found for this order.": "Ba a sami rasidin biyan ARFTECH Wallet da aka tabbatar don wannan oda ba.",
    "Wallet service is temporarily unavailable.": "Sabis ɗin walat ba ya samuwa na ɗan lokaci.",
    "Preparing your secure Paystack checkout…": "Ana shirya biyan Paystack mai tsaro…",
    "Wallet funding could not be started.": "Ba a iya fara saka kuɗi a walat ba.",
    "Your profile has been saved.": "An adana bayanan asusunka.",
    "Profile could not be saved.": "Ba a iya adana bayanan asusu ba.",
    "Your account was created. Enter the verification code sent to your email.": "An ƙirƙiri asusunka. Shigar da lambar tabbatarwa da aka aika zuwa imel ɗinka.",
    "Signed in successfully.": "An shiga cikin nasara.",
  });
  Object.assign(translations.yo, {
    "Your saved address is ready. Make any changes and save.": "A ti ṣetán àdírẹ́sì tí o ti fipamọ́. Ṣe àtúnṣe bí ó bá yẹ, kí o sì fi pamọ́.",
    "We could not load your saved address. You can still enter a new address.": "A kò lè ṣí àdírẹ́sì tí o ti fipamọ́. O tún lè tẹ àdírẹ́sì tuntun sílẹ̀.",
    "Saving your address securely…": "A ń fi àdírẹ́sì rẹ pamọ́ ní ààbò…",
    "Your shipping address is saved and ready for checkout.": "A ti fi àdírẹ́sì ìfijiṣẹ́ rẹ pamọ́, ó sì ti ṣetán fún ìsanwó.",
    "We could not save your address. Please try again.": "A kò lè fi àdírẹ́sì rẹ pamọ́. Jọ̀wọ́ tún gbìyànjú.",
    "Your cart is empty. Add products from the catalogue.": "Kẹ̀kẹ́ ọjà rẹ ṣófo. Fi àwọn ọjà kún un láti inú àkójọ ọjà.",
    "Checking free-delivery eligibility and calculating any delivery charge…": "A ń ṣàyẹ̀wò bóyá ìfijiṣẹ́ ọ̀fẹ́ yẹ, a sì ń ṣírò owó ìfijiṣẹ́ bí ó bá wà…",
    "Delivery quote calculated. Review the amount and accept before payment.": "A ti ṣírò owó ìfijiṣẹ́. Ṣàyẹ̀wò iye náà kí o sì fọwọ́ sí i kí o tó sanwó.",
    "Automatic delivery pricing is unavailable. No payment was taken.": "Iṣírò owó ìfijiṣẹ́ aládàáṣiṣẹ́ kò sí. A kò gba owó kankan.",
    "Your order is already prepared. Complete or allow that checkout to expire before changing the cart.": "A ti ṣètò àṣẹ ọjà rẹ tẹ́lẹ̀. Parí ìsanwó náà tàbí jẹ́ kí ó parí kí o tó yí kẹ̀kẹ́ ọjà padà.",
    "We could not confirm the payment yet. Do not pay again; check this same order again shortly.": "A kò tíì lè jẹ́rìí ìsanwó náà. Má tún sanwó; tún ṣàyẹ̀wò àṣẹ ọjà yìí lẹ́yìn ìgbà díẹ̀.",
    "A confirmed ARFTECH Wallet payment receipt was not found for this order.": "A kò rí ìwé ẹ̀rí ìsanwó ARFTECH Wallet tí a fọwọ́ sí fún àṣẹ ọjà yìí.",
    "Wallet service is temporarily unavailable.": "Iṣẹ́ àpamọ́ owó kò sí fún ìgbà díẹ̀.",
    "Preparing your secure Paystack checkout…": "A ń pèsè ìsanwó Paystack rẹ ní ààbò…",
    "Wallet funding could not be started.": "A kò lè bẹ̀rẹ̀ fífi owó sínú àpamọ́.",
    "Your profile has been saved.": "A ti fi profaili rẹ pamọ́.",
    "Profile could not be saved.": "A kò lè fi profaili pamọ́.",
    "Your account was created. Enter the verification code sent to your email.": "A ti ṣẹ̀dá àkọọ́lẹ̀ rẹ. Tẹ kóòdù ìjẹ́rìí tí a fi ránṣẹ́ sí í-meèlì rẹ.",
    "Signed in successfully.": "O ti wọlé dáadáa.",
  });
  Object.assign(translations.ig, {
    "Your saved address is ready. Make any changes and save.": "Adreesị i chekwara adịla njikere. Mee mgbanwe ma ọ bụrụ na ọ dị mkpa, wee chekwaa ya.",
    "We could not load your saved address. You can still enter a new address.": "Anyị enweghị ike ibudata adreesị i chekwara. Ị ka nwere ike itinye adreesị ọhụrụ.",
    "Saving your address securely…": "A na-echekwa adreesị gị nke ọma…",
    "Your shipping address is saved and ready for checkout.": "Echekwala adreesị nnyefe gị, ọ dịkwa njikere maka ịkwụ ụgwọ.",
    "We could not save your address. Please try again.": "Anyị enweghị ike ichekwa adreesị gị. Biko nwaa ọzọ.",
    "Your cart is empty. Add products from the catalogue.": "Akpa ịzụ ahịa gị tọgbọ chakoo. Tinye ngwaahịa site na katalọgụ.",
    "Checking free-delivery eligibility and calculating any delivery charge…": "A na-enyocha ma nnyefe efu ọ ga-ekwe omume ma na-agbakọ ụgwọ nnyefe ma ọ bụrụ na ọ dị…",
    "Delivery quote calculated. Review the amount and accept before payment.": "Agbakọọla ụgwọ nnyefe. Lelee ego ahụ ma kwenye tupu ịkwụ ụgwọ.",
    "Automatic delivery pricing is unavailable. No payment was taken.": "Ọnụahịa nnyefe akpaghị aka adịghị ugbu a. Ewepụtaghị ego ọ bụla.",
    "Your order is already prepared. Complete or allow that checkout to expire before changing the cart.": "E doziela iwu gị. Mechaa ịkwụ ụgwọ ahụ ma ọ bụ hapụ ya ka ọ kubie tupu ịgbanwe akpa ịzụ ahịa.",
    "We could not confirm the payment yet. Do not pay again; check this same order again shortly.": "Anyị enwebeghị ike kwenye ịkwụ ụgwọ ahụ. Akwụla ọzọ; lelee otu iwu a ọzọ obere oge.",
    "A confirmed ARFTECH Wallet payment receipt was not found for this order.": "Ahụghị akwụkwọ nnata ịkwụ ụgwọ ARFTECH Wallet akwadoro maka iwu a.",
    "Wallet service is temporarily unavailable.": "Ọrụ obere akpa ego adịghị nwa oge.",
    "Preparing your secure Paystack checkout…": "A na-akwadebe ịkwụ ụgwọ Paystack gị nke ọma…",
    "Wallet funding could not be started.": "Enweghị ike ịmalite itinye ego na obere akpa.",
    "Your profile has been saved.": "Echekwala profaịlụ gị.",
    "Profile could not be saved.": "Enweghị ike ichekwa profaịlụ.",
    "Your account was created. Enter the verification code sent to your email.": "Emeela akaụntụ gị. Tinye koodu nkwenye ezigara na email gị.",
    "Signed in successfully.": "Nbanye gara nke ọma.",
  });
  Object.assign(translations.ar, {
    "Your saved address is ready. Make any changes and save.": "عنوانك المحفوظ جاهز. أجرِ أي تعديلات ثم احفظها.",
    "We could not load your saved address. You can still enter a new address.": "تعذر تحميل عنوانك المحفوظ. لا يزال بإمكانك إدخال عنوان جديد.",
    "Saving your address securely…": "جارٍ حفظ عنوانك بأمان…",
    "Your shipping address is saved and ready for checkout.": "تم حفظ عنوان التوصيل وأصبح جاهزًا لإتمام الشراء.",
    "We could not save your address. Please try again.": "تعذر حفظ عنوانك. يُرجى المحاولة مرة أخرى.",
    "Your cart is empty. Add products from the catalogue.": "سلة التسوق فارغة. أضف منتجات من الكتالوج.",
    "Checking free-delivery eligibility and calculating any delivery charge…": "جارٍ التحقق من أهلية التوصيل المجاني وحساب أي رسوم توصيل…",
    "Delivery quote calculated. Review the amount and accept before payment.": "تم احتساب تكلفة التوصيل. راجع المبلغ ووافق عليه قبل الدفع.",
    "Automatic delivery pricing is unavailable. No payment was taken.": "تسعير التوصيل التلقائي غير متاح. لم يتم خصم أي مبلغ.",
    "Your order is already prepared. Complete or allow that checkout to expire before changing the cart.": "تم تجهيز طلبك بالفعل. أكمل عملية الدفع أو انتظر انتهاء صلاحيتها قبل تعديل السلة.",
    "We could not confirm the payment yet. Do not pay again; check this same order again shortly.": "لم نتمكن من تأكيد الدفع بعد. لا تدفع مرة أخرى؛ تحقق من الطلب نفسه بعد قليل.",
    "A confirmed ARFTECH Wallet payment receipt was not found for this order.": "لم يتم العثور على إيصال دفع مؤكد من محفظة ARFTECH لهذا الطلب.",
    "Wallet service is temporarily unavailable.": "خدمة المحفظة غير متاحة مؤقتًا.",
    "Preparing your secure Paystack checkout…": "جارٍ تجهيز عملية دفع Paystack الآمنة…",
    "Wallet funding could not be started.": "تعذر بدء تمويل المحفظة.",
    "Your profile has been saved.": "تم حفظ ملفك الشخصي.",
    "Profile could not be saved.": "تعذر حفظ الملف الشخصي.",
    "Your account was created. Enter the verification code sent to your email.": "تم إنشاء حسابك. أدخل رمز التحقق المرسل إلى بريدك الإلكتروني.",
    "Signed in successfully.": "تم تسجيل الدخول بنجاح.",
  });


  // Live service-centre pricing, identity-consent and catalogue feedback.
  Object.assign(translations.fr, {
    "Add money to your wallet": "Ajouter de l’argent à votre portefeuille",
    "Choose an amount, continue to Paystack, then verify your payment.": "Choisissez un montant, continuez vers Paystack, puis vérifiez votre paiement.",
    "Retry wallet connection": "Réessayer la connexion au portefeuille",
    "Checking current provider pricing…": "Vérification des tarifs actuels du fournisseur…",
    "Secure customer session is still loading. Please reopen this service.": "La session client sécurisée est toujours en cours de chargement. Veuillez rouvrir ce service.",
    "Provider catalogue price (not final charge):": "Prix du catalogue fournisseur (pas le montant final) :",
    "Live modification options not confirmed for this account.": "Les options de modification en direct ne sont pas confirmées pour ce compte.",
    "Price or account eligibility not confirmed yet.": "Le prix ou l’éligibilité du compte n’a pas encore été confirmé.",
    "Live service pricing checked. No identity details were submitted and no wallet charge was made.": "Les tarifs du service ont été vérifiés. Aucune donnée d’identité n’a été soumise et aucun montant n’a été débité du portefeuille.",
    "Live pricing unavailable. No request or charge was made.": "Les tarifs en direct sont indisponibles. Aucune demande ni aucun débit n’a été effectué.",
    "Could not load provider pricing.": "Impossible de charger les tarifs du fournisseur.",
    "Browse approved Regular and SME data plans": "Parcourir les forfaits Regular et SME approuvés",
    "Browse approved Regular data plans": "Parcourir les forfaits de données Regular approuvés",
    "SME Data is a separate service and remains unavailable until ARFTECH approves and publishes its transaction policy. Regular data plans remain available below. No SME data request or wallet charge will be made.": "Les données SME sont un service distinct et restent indisponibles jusqu’à ce qu’ARFTECH approuve et publie sa politique de transaction. Les forfaits de données réguliers restent disponibles ci-dessous. Aucune demande SME ni aucun débit du portefeuille ne sera effectué.",
    "Select a network and enter the recipient and amount.": "Sélectionnez un réseau et saisissez le destinataire et le montant.",
    "Electricity and cable TV self-service options.": "Options libre-service pour l’électricité et la télévision câblée.",
    "Education PINs and other supported education products.": "Codes PIN éducatifs et autres produits éducatifs pris en charge.",
    "Choose a self-service option or submit a request for an assisted identity service.": "Choisissez une option en libre-service ou soumettez une demande d’assistance pour un service d’identité.",
    "Prepaid and postpaid electricity tokens and bill payments.": "Jetons et factures d’électricité prépayés et postpayés.",
    "Fee confirmation will appear after the live provider price is confirmed.": "La confirmation des frais apparaîtra après validation du tarif en direct du fournisseur.",
    "A single provider catalogue price is not available. You cannot proceed yet.": "Un prix unique du catalogue fournisseur n’est pas disponible. Vous ne pouvez pas continuer pour le moment.",
    "Verify your NIN details with your explicit consent.": "Vérifiez vos informations NIN avec votre consentement explicite.",
    "Verify your BVN details with your explicit consent.": "Vérifiez vos informations BVN avec votre consentement explicite.",
    "Choose an eligible NIN slip format after successful verification.": "Choisissez un format de relevé NIN admissible après vérification réussie.",
    "Requires your NIMC enrolment tracking ID.": "Votre identifiant de suivi d’inscription NIMC est requis.",
    "Available options and fees depend on the supported banking pipeline.": "Les options et frais disponibles dépendent du circuit bancaire pris en charge.",
  });
  Object.assign(translations.ha, {
    "Add money to your wallet": "Ƙara kuɗi a cikin walat ɗinka",
    "Choose an amount, continue to Paystack, then verify your payment.": "Zaɓi adadi, ci gaba zuwa Paystack, sannan tabbatar da biyan kuɗinka.",
    "Retry wallet connection": "Sake haɗa walat",
    "Checking current provider pricing…": "Ana duba farashin mai samar da sabis na yanzu…",
    "Secure customer session is still loading. Please reopen this service.": "Ana ci gaba da loda zaman abokin ciniki mai tsaro. Da fatan sake buɗe wannan sabis.",
    "Provider catalogue price (not final charge):": "Farashin kundin mai samar da sabis (ba kuɗin ƙarshe ba):",
    "Live modification options not confirmed for this account.": "Ba a tabbatar da zaɓuɓɓukan gyara kai tsaye ga wannan asusu ba.",
    "Price or account eligibility not confirmed yet.": "Ba a tabbatar da farashi ko cancantar asusun ba tukuna.",
    "Live service pricing checked. No identity details were submitted and no wallet charge was made.": "An duba farashin sabis kai tsaye. Ba a aika bayanan shaida ba kuma ba a cire kuɗi daga walat ba.",
    "Live pricing unavailable. No request or charge was made.": "Farashin kai tsaye ba ya samuwa. Ba a yi buƙata ko cire kuɗi ba.",
    "Could not load provider pricing.": "Ba a iya loda farashin mai samar da sabis ba.",
    "Browse approved Regular and SME data plans": "Duba kunshin bayanai Regular da SME da aka amince da su",
    "Browse approved Regular data plans": "Duba kunshin bayanai na Regular da aka amince da su",
    "SME Data is a separate service and remains unavailable until ARFTECH approves and publishes its transaction policy. Regular data plans remain available below. No SME data request or wallet charge will be made.": "SME Data sabis ne dabam kuma ba zai samu ba sai ARFTECH ta amince kuma ta wallafa manufofin cinikinsa. Kunshin data na yau da kullum suna nan a ƙasa. Ba za a aika buƙatar SME ko cire kuɗi daga walat ba.",
    "Select a network and enter the recipient and amount.": "Zaɓi hanyar sadarwa sannan shigar da mai karɓa da adadi.",
    "Electricity and cable TV self-service options.": "Zaɓuɓɓukan biyan wutar lantarki da talabijin na USB kai tsaye.",
    "Education PINs and other supported education products.": "Lambobin PIN na ilimi da sauran kayayyakin ilimi da ake tallafawa.",
    "Choose a self-service option or submit a request for an assisted identity service.": "Zaɓi sabis na kai tsaye ko aika buƙata don taimakon sabis na shaida.",
    "Prepaid and postpaid electricity tokens and bill payments.": "Lambobin wutar lantarki na biya kafin amfani da bayan amfani da biyan kuɗi.",
    "Fee confirmation will appear after the live provider price is confirmed.": "Tabbacin kuɗin sabis zai bayyana bayan an tabbatar da farashin mai samar da sabis kai tsaye.",
    "A single provider catalogue price is not available. You cannot proceed yet.": "Ba a samu farashi guda daga kundin mai samar da sabis ba. Ba za ka iya ci gaba yanzu ba.",
    "Verify your NIN details with your explicit consent.": "Tabbatar da bayanan NIN ɗinka tare da cikakken izininka.",
    "Verify your BVN details with your explicit consent.": "Tabbatar da bayanan BVN ɗinka tare da cikakken izininka.",
    "Choose an eligible NIN slip format after successful verification.": "Zaɓi nau'in takardar NIN da ya dace bayan an tabbatar cikin nasara.",
    "Requires your NIMC enrolment tracking ID.": "Ana buƙatar lambar bin diddigin rajistar NIMC ɗinka.",
    "Available options and fees depend on the supported banking pipeline.": "Zaɓuɓɓuka da kuɗaɗe da ake da su sun danganta da tsarin banki da ake tallafawa.",
  });
  Object.assign(translations.yo, {
    "Add money to your wallet": "Fi owó kún àpamọ́ owó rẹ",
    "Choose an amount, continue to Paystack, then verify your payment.": "Yan iye owó, tẹ̀síwájú sí Paystack, kí o sì jẹ́rìí ìsanwó rẹ.",
    "Retry wallet connection": "Tún so àpamọ́ owó pọ̀",
    "Checking current provider pricing…": "A ń ṣàyẹ̀wò iye owó olùpèsè iṣẹ́ lọ́wọ́lọ́wọ́…",
    "Secure customer session is still loading. Please reopen this service.": "Ìpàdé oníbàárà tó ní ààbò ṣì ń rù. Jọ̀wọ́ tún ṣí iṣẹ́ yìí.",
    "Provider catalogue price (not final charge):": "Iye owó àkójọ olùpèsè (kì í ṣe owó ìkẹyìn):",
    "Live modification options not confirmed for this account.": "A kò tíì jẹ́rìí àwọn àṣàyàn àtúnṣe fún àkọọ́lẹ̀ yìí.",
    "Price or account eligibility not confirmed yet.": "A kò tíì jẹ́rìí iye owó tàbí bóyá àkọọ́lẹ̀ náà yẹ.",
    "Live service pricing checked. No identity details were submitted and no wallet charge was made.": "A ti ṣàyẹ̀wò iye owó iṣẹ́. A kò fi àlàyé ìdánimọ̀ ránṣẹ́, a kò sì gba owó kúrò ní àpamọ́.",
    "Live pricing unavailable. No request or charge was made.": "Iye owó lọ́wọ́lọ́wọ́ kò sí. A kò ṣe ìbéèrè tàbí gba owó kankan.",
    "Could not load provider pricing.": "A kò lè ṣí iye owó olùpèsè iṣẹ́.",
    "Browse approved Regular and SME data plans": "Wo àwọn ètò dátà Regular àti SME tí a fọwọ́ sí",
    "Browse approved Regular data plans": "Wo àwọn ètò dátà Regular tí a fọwọ́ sí",
    "SME Data is a separate service and remains unavailable until ARFTECH approves and publishes its transaction policy. Regular data plans remain available below. No SME data request or wallet charge will be made.": "SME Data jẹ́ iṣẹ́ ọ̀tọ̀, kò sì ní ṣiṣẹ́ títí ARFTECH yóò fi fọwọ́ sí àti tẹ ìlànà ìṣòwò rẹ̀ jáde. Àwọn ètò data déédéé ṣì wà ní ìsàlẹ̀. A kò ní fi ìbéèrè SME ránṣẹ́ tàbí gba owó nínú wallet.",
    "Select a network and enter the recipient and amount.": "Yan nẹ́tíwọ́ọ̀kì kan, kí o sì tẹ olùgbà àti iye owó sílẹ̀.",
    "Electricity and cable TV self-service options.": "Àwọn àṣàyàn iṣẹ́ iná mànàmáná àti tẹlifíṣọ̀nù káébù fúnra ẹni.",
    "Education PINs and other supported education products.": "Àwọn PIN ẹ̀kọ́ àti àwọn ọjà ẹ̀kọ́ míì tí a ń ṣe àtìlẹ́yìn fún.",
    "Choose a self-service option or submit a request for an assisted identity service.": "Yan iṣẹ́ tí o lè ṣe fúnra rẹ tàbí fi ìbéèrè ránṣẹ́ fún ìrànlọ́wọ́ iṣẹ́ ìdánimọ̀.",
    "Prepaid and postpaid electricity tokens and bill payments.": "Àwọn kóòdù iná mànàmáná ìsanwó ṣáájú àti lẹ́yìn lílo, àti ìsanwó owó.",
    "Fee confirmation will appear after the live provider price is confirmed.": "Ìjẹ́rìí owó iṣẹ́ yóò hàn lẹ́yìn tí a bá jẹ́rìí iye owó olùpèsè.",
    "A single provider catalogue price is not available. You cannot proceed yet.": "Iye owó kan ṣoṣo láti inú àkójọ olùpèsè kò sí. O kò lè tẹ̀síwájú báyìí.",
    "Verify your NIN details with your explicit consent.": "Jẹ́rìí àwọn àlàyé NIN rẹ pẹ̀lú ìfọwọ́sí rẹ kedere.",
    "Verify your BVN details with your explicit consent.": "Jẹ́rìí àwọn àlàyé BVN rẹ pẹ̀lú ìfọwọ́sí rẹ kedere.",
    "Choose an eligible NIN slip format after successful verification.": "Yan irú ìwé NIN tó yẹ lẹ́yìn ìjẹ́rìí tó ṣàṣeyọrí.",
    "Requires your NIMC enrolment tracking ID.": "A nílò nọ́ńbà ìtọpinpin ìforúkọsílẹ̀ NIMC rẹ.",
    "Available options and fees depend on the supported banking pipeline.": "Àwọn àṣàyàn àti owó iṣẹ́ tó wà sinmi lórí ètò báńkì tí a ń ṣe àtìlẹ́yìn fún.",
  });
  Object.assign(translations.ig, {
    "Add money to your wallet": "Tinye ego na obere akpa gị",
    "Choose an amount, continue to Paystack, then verify your payment.": "Họrọ ego, gaa n'ihu na Paystack, wee nyochaa ịkwụ ụgwọ gị.",
    "Retry wallet connection": "Nwaa ijikọ obere akpa ọzọ",
    "Checking current provider pricing…": "A na-enyocha ọnụahịa onye na-eweta ọrụ ugbu a…",
    "Secure customer session is still loading. Please reopen this service.": "A ka na-ebudata nnọkọ ndị ahịa echekwara. Biko mepee ọrụ a ọzọ.",
    "Provider catalogue price (not final charge):": "Ọnụahịa katalọgụ onye na-eweta ọrụ (ọ bụghị ụgwọ ikpeazụ):",
    "Live modification options not confirmed for this account.": "Ekwenyebeghị nhọrọ mgbanwe ozugbo maka akaụntụ a.",
    "Price or account eligibility not confirmed yet.": "Ekwenyebeghị ọnụahịa ma ọ bụ ntozu akaụntụ.",
    "Live service pricing checked. No identity details were submitted and no wallet charge was made.": "Enyochala ọnụahịa ọrụ ugbu a. E tinyebeghị nkọwa njirimara ọ bụla ma ewepụtaghị ego na obere akpa.",
    "Live pricing unavailable. No request or charge was made.": "Ọnụahịa ozugbo adịghị. Emeghị arịrịọ ma ọ bụ wepụ ego ọ bụla.",
    "Could not load provider pricing.": "Enweghị ike ibudata ọnụahịa onye na-eweta ọrụ.",
    "Browse approved Regular and SME data plans": "Chọgharịa atụmatụ data Regular na SME akwadoro",
    "Browse approved Regular data plans": "Chọgharịa atụmatụ data Regular akwadoro",
    "SME Data is a separate service and remains unavailable until ARFTECH approves and publishes its transaction policy. Regular data plans remain available below. No SME data request or wallet charge will be made.": "SME Data bụ ọrụ dị iche, ọ gaghị adị ruo mgbe ARFTECH kwadoro ma bipụta iwu azụmahịa ya. Atụmatụ data nkịtị ka dị n'okpuru. A gaghị eziga arịrịọ SME ma ọ bụ wepụ ego na wallet.",
    "Select a network and enter the recipient and amount.": "Họrọ netwọkụ ma tinye onye nnata na ego.",
    "Electricity and cable TV self-service options.": "Nhọrọ ọrụ ọkụ eletrik na telivishọn USB nke onwe.",
    "Education PINs and other supported education products.": "PIN agụmakwụkwọ na ngwaahịa agụmakwụkwọ ndị ọzọ akwadoro.",
    "Choose a self-service option or submit a request for an assisted identity service.": "Họrọ nhọrọ ọrụ onwe gị ma ọ bụ nyefee arịrịọ maka enyemaka ọrụ njirimara.",
    "Prepaid and postpaid electricity tokens and bill payments.": "Token ọkụ eletrik akwụgoro tupu na mgbe e mesịrị yana ịkwụ ụgwọ.",
    "Fee confirmation will appear after the live provider price is confirmed.": "Nkwenye ụgwọ ga-apụta mgbe akwadoro ọnụahịa onye na-eweta ọrụ ugbu a.",
    "A single provider catalogue price is not available. You cannot proceed yet.": "Enweghị otu ọnụahịa katalọgụ onye na-eweta ọrụ dị. Ị gaghị aga n'ihu ugbu a.",
    "Verify your NIN details with your explicit consent.": "Nyochaa nkọwa NIN gị site na nkwenye doro anya gị.",
    "Verify your BVN details with your explicit consent.": "Nyochaa nkọwa BVN gị site na nkwenye doro anya gị.",
    "Choose an eligible NIN slip format after successful verification.": "Họrọ ụdị akwụkwọ NIN kwesịrị ekwesị mgbe nyochachara nke ọma.",
    "Requires your NIMC enrolment tracking ID.": "Achọrọ ID nsochi ndebanye aha NIMC gị.",
    "Available options and fees depend on the supported banking pipeline.": "Nhọrọ na ụgwọ dị na-adabere na usoro ụlọ akụ akwadoro.",
  });
  Object.assign(translations.ar, {
    "Add money to your wallet": "أضف أموالًا إلى محفظتك",
    "Choose an amount, continue to Paystack, then verify your payment.": "اختر مبلغًا، ثم تابع إلى Paystack وتحقق من دفعتك.",
    "Retry wallet connection": "إعادة محاولة الاتصال بالمحفظة",
    "Checking current provider pricing…": "جارٍ التحقق من أسعار مزود الخدمة الحالية…",
    "Secure customer session is still loading. Please reopen this service.": "لا تزال جلسة العميل الآمنة قيد التحميل. يُرجى فتح هذه الخدمة مجددًا.",
    "Provider catalogue price (not final charge):": "سعر قائمة مزود الخدمة (ليس المبلغ النهائي):",
    "Live modification options not confirmed for this account.": "لم يتم تأكيد خيارات التعديل المباشرة لهذا الحساب.",
    "Price or account eligibility not confirmed yet.": "لم يتم تأكيد السعر أو أهلية الحساب بعد.",
    "Live service pricing checked. No identity details were submitted and no wallet charge was made.": "تم التحقق من أسعار الخدمة المباشرة. لم تُرسل أي بيانات هوية ولم يتم خصم أي مبلغ من المحفظة.",
    "Live pricing unavailable. No request or charge was made.": "الأسعار المباشرة غير متاحة. لم يتم تقديم طلب أو خصم أي مبلغ.",
    "Could not load provider pricing.": "تعذر تحميل أسعار مزود الخدمة.",
    "Browse approved Regular and SME data plans": "تصفح باقات البيانات Regular وSME المعتمدة",
    "Browse approved Regular data plans": "تصفح باقات بيانات Regular المعتمدة",
    "SME Data is a separate service and remains unavailable until ARFTECH approves and publishes its transaction policy. Regular data plans remain available below. No SME data request or wallet charge will be made.": "بيانات SME خدمة مستقلة وستظل غير متاحة حتى تعتمد ARFTECH سياسة المعاملات الخاصة بها وتنشرها. تظل باقات البيانات العادية متاحة أدناه. لن يتم إرسال طلب SME أو خصم أي مبلغ من المحفظة.",
    "Select a network and enter the recipient and amount.": "اختر شبكة وأدخل بيانات المستلم والمبلغ.",
    "Electricity and cable TV self-service options.": "خيارات الخدمة الذاتية للكهرباء والتلفزيون الكبلي.",
    "Education PINs and other supported education products.": "أرقام PIN التعليمية وغيرها من المنتجات التعليمية المدعومة.",
    "Choose a self-service option or submit a request for an assisted identity service.": "اختر خدمة ذاتية أو أرسل طلبًا للحصول على مساعدة في خدمة الهوية.",
    "Prepaid and postpaid electricity tokens and bill payments.": "رموز الكهرباء مسبقة الدفع وآجلة الدفع وسداد الفواتير.",
    "Fee confirmation will appear after the live provider price is confirmed.": "سيظهر تأكيد الرسوم بعد التحقق من السعر المباشر لمزود الخدمة.",
    "A single provider catalogue price is not available. You cannot proceed yet.": "لا يتوفر سعر موحد في قائمة مزود الخدمة. لا يمكنك المتابعة الآن.",
    "Verify your NIN details with your explicit consent.": "تحقق من بيانات NIN الخاصة بك بموافقتك الصريحة.",
    "Verify your BVN details with your explicit consent.": "تحقق من بيانات BVN الخاصة بك بموافقتك الصريحة.",
    "Choose an eligible NIN slip format after successful verification.": "اختر تنسيق مستند NIN المؤهل بعد إتمام التحقق بنجاح.",
    "Requires your NIMC enrolment tracking ID.": "يتطلب رقم تتبع تسجيل NIMC الخاص بك.",
    "Available options and fees depend on the supported banking pipeline.": "تعتمد الخيارات والرسوم المتاحة على مسار المعالجة المصرفية المدعوم.",
  });


  // Customer dashboard overview and airtime journey copy. These are display-only
  // translations: amounts, network names, customer records and live data stay intact.
  Object.assign(translations.fr, {
    "Financial & activity overview":"Aperçu financier et de l’activité",
    "Key figures and recent records from your account.":"Chiffres clés et activités récentes de votre compte.",
    "View all transactions →":"Voir toutes les transactions →",
    "Recent money in":"Derniers crédits",
    "Credits in the transactions shown below":"Crédits parmi les transactions affichées ci-dessous",
    "Recent money out":"Derniers débits",
    "Debits in the transactions shown below":"Débits parmi les transactions affichées ci-dessous",
    "Order records":"Historique des commandes",
    "Orders currently loaded":"Commandes actuellement chargées",
    "Wallet records":"Opérations du portefeuille",
    "Active requests":"Demandes en cours",
    "Orders still in progress":"Commandes toujours en cours",
    "Wallet statement & transaction records":"Relevé du portefeuille et historique des transactions",
    "Orders & service request records":"Commandes et demandes de service",
    "Wallet summary":"Résumé du portefeuille",
    "Recent orders":"Commandes récentes",
    "Continue shopping →":"Continuer les achats →",
    "Loading your order history…":"Chargement de l’historique de vos commandes…",
    "Load more orders":"Charger plus de commandes",
    "Checking secure wallet service…":"Vérification du service sécurisé de portefeuille…",
    "1. Choose your network":"1. Choisissez votre réseau",
    "2. Choose amount":"2. Choisissez un montant",
    "Tap an amount below, or enter a different amount.":"Touchez un montant ci-dessous ou saisissez un autre montant.",
    "Another amount (optional)":"Autre montant (facultatif)",
    "3. Recipient phone number":"3. Numéro de téléphone du destinataire",
    "Review airtime purchase":"Vérifier l’achat de crédit téléphonique",
    "Confirm airtime purchase":"Confirmer l’achat de crédit téléphonique",
    "Please check the network, phone number and amount before proceeding.":"Veuillez vérifier le réseau, le numéro de téléphone et le montant avant de continuer.",
    "Yes, buy airtime":"Oui, acheter du crédit téléphonique"
  });
  Object.assign(translations.ha, {
    "Financial & activity overview":"Taƙaitaccen kuɗi da ayyuka",
    "Key figures and recent records from your account.":"Muhimman lambobi da bayanan asusunka na baya-bayan nan.",
    "View all transactions →":"Duba duk mu'amaloli →",
    "Recent money in":"Kuɗin da aka shigar kwanan nan",
    "Credits in the transactions shown below":"Kuɗin shiga a mu'amalolin da aka nuna a ƙasa",
    "Recent money out":"Kuɗin da aka kashe kwanan nan",
    "Debits in the transactions shown below":"Kuɗin fita a mu'amalolin da aka nuna a ƙasa",
    "Order records":"Bayanan oda",
    "Orders currently loaded":"Oda da aka loda yanzu",
    "Wallet records":"Bayanan walat",
    "Active requests":"Buƙatun da ke gudana",
    "Orders still in progress":"Oda da ake kan aiwatarwa",
    "Wallet statement & transaction records":"Bayanan walat da tarihin mu'amaloli",
    "Orders & service request records":"Bayanan oda da buƙatun sabis",
    "Wallet summary":"Taƙaitaccen walat",
    "Recent orders":"Oda na baya-bayan nan",
    "Continue shopping →":"Ci gaba da sayayya →",
    "Loading your order history…":"Ana loda tarihin odarka…",
    "Load more orders":"Loda ƙarin oda",
    "Checking secure wallet service…":"Ana duba amintaccen sabis na walat…",
    "1. Choose your network":"1. Zaɓi hanyar sadarwarka",
    "2. Choose amount":"2. Zaɓi adadi",
    "Tap an amount below, or enter a different amount.":"Taɓa adadin da ke ƙasa ko shigar da wani adadi.",
    "Another amount (optional)":"Wani adadi (na zaɓi)",
    "3. Recipient phone number":"3. Lambar wayar mai karɓa",
    "Review airtime purchase":"Duba sayen katin waya",
    "Confirm airtime purchase":"Tabbatar da sayen katin waya",
    "Please check the network, phone number and amount before proceeding.":"Da fatan za ka duba hanyar sadarwa, lambar waya da adadi kafin ci gaba.",
    "Yes, buy airtime":"Eh, sayi katin waya"
  });
  Object.assign(translations.yo, {
    "Financial & activity overview":"Àkótán owó àti ìṣe",
    "Key figures and recent records from your account.":"Àwọn nọ́ńbà pàtàkì àti àkọsílẹ̀ àkọọ́lẹ̀ rẹ láìpẹ́ yìí.",
    "View all transactions →":"Wo gbogbo ìṣòwò owó →",
    "Recent money in":"Owó tó wọlé láìpẹ́",
    "Credits in the transactions shown below":"Owó tó wọlé nínú àwọn ìṣòwò tó wà ní ìsàlẹ̀",
    "Recent money out":"Owó tó jáde láìpẹ́",
    "Debits in the transactions shown below":"Owó tó jáde nínú àwọn ìṣòwò tó wà ní ìsàlẹ̀",
    "Order records":"Àkọsílẹ̀ àṣẹ ọjà",
    "Orders currently loaded":"Àwọn àṣẹ ọjà tó ti wọlé báyìí",
    "Wallet records":"Àkọsílẹ̀ àpamọ́ owó",
    "Active requests":"Àwọn ìbéèrè tó ń lọ lọ́wọ́",
    "Orders still in progress":"Àwọn àṣẹ ọjà tó ṣì ń lọ lọ́wọ́",
    "Wallet statement & transaction records":"Àkọsílẹ̀ àpamọ́ owó àti ìṣòwò",
    "Orders & service request records":"Àkọsílẹ̀ àṣẹ ọjà àti ìbéèrè iṣẹ́",
    "Wallet summary":"Àkótán àpamọ́ owó",
    "Recent orders":"Àwọn àṣẹ ọjà tuntun",
    "Continue shopping →":"Tẹ̀síwájú ríra ọjà →",
    "Loading your order history…":"Ó ń ṣí àkọsílẹ̀ àṣẹ ọjà rẹ…",
    "Load more orders":"Ṣí àwọn àṣẹ ọjà sí i",
    "Checking secure wallet service…":"Ó ń ṣàyẹ̀wò iṣẹ́ àpamọ́ owó tó ní ààbò…",
    "1. Choose your network":"1. Yan nẹ́tíwọ́ọ̀kì rẹ",
    "2. Choose amount":"2. Yan iye owó",
    "Tap an amount below, or enter a different amount.":"Tẹ iye kan ní ìsàlẹ̀, tàbí kọ iye mìíràn sílẹ̀.",
    "Another amount (optional)":"Iye mìíràn (kì í ṣe dandan)",
    "3. Recipient phone number":"3. Nọ́ńbà fóònù olùgbà",
    "Review airtime purchase":"Ṣàyẹ̀wò ríra kírẹ́dí fóònù",
    "Confirm airtime purchase":"Jẹ́rìí ríra kírẹ́dí fóònù",
    "Please check the network, phone number and amount before proceeding.":"Jọ̀wọ́ ṣàyẹ̀wò nẹ́tíwọ́ọ̀kì, nọ́ńbà fóònù àti iye owó kí o tó tẹ̀síwájú.",
    "Yes, buy airtime":"Bẹ́ẹ̀ni, ra kírẹ́dí fóònù"
  });
  Object.assign(translations.ig, {
    "Financial & activity overview":"Nchịkọta ego na ihe omume",
    "Key figures and recent records from your account.":"Ọnụọgụ dị mkpa na ndekọ akaụntụ gị kacha ọhụrụ.",
    "View all transactions →":"Lee azụmahịa niile →",
    "Recent money in":"Ego batara nso nso a",
    "Credits in the transactions shown below":"Ego etinyere na azụmahịa ndị e gosiri n'okpuru",
    "Recent money out":"Ego pụrụ nso nso a",
    "Debits in the transactions shown below":"Ego ewepụrụ na azụmahịa ndị e gosiri n'okpuru",
    "Order records":"Ndekọ iwu ngwaahịa",
    "Orders currently loaded":"Iwu ndị ebudatara ugbu a",
    "Wallet records":"Ndekọ obere akpa",
    "Active requests":"Arịrịọ ndị na-aga n'ihu",
    "Orders still in progress":"Iwu ndị a ka na-arụ ọrụ",
    "Wallet statement & transaction records":"Nkwupụta obere akpa na ndekọ azụmahịa",
    "Orders & service request records":"Ndekọ iwu na arịrịọ ọrụ",
    "Wallet summary":"Nchịkọta obere akpa",
    "Recent orders":"Iwu kacha ọhụrụ",
    "Continue shopping →":"Gaa n'ihu ịzụ ahịa →",
    "Loading your order history…":"A na-ebudata akụkọ iwu gị…",
    "Load more orders":"Budata iwu ndị ọzọ",
    "Checking secure wallet service…":"A na-enyocha ọrụ obere akpa echekwara…",
    "1. Choose your network":"1. Họrọ netwọkụ gị",
    "2. Choose amount":"2. Họrọ ego",
    "Tap an amount below, or enter a different amount.":"Pịa ego dị n'okpuru, ma ọ bụ tinye ego ọzọ.",
    "Another amount (optional)":"Ego ọzọ (ọ bụghị iwu)",
    "3. Recipient phone number":"3. Nọmba ekwentị onye nnata",
    "Review airtime purchase":"Nyochaa ịzụta airtime",
    "Confirm airtime purchase":"Kwenye ịzụta airtime",
    "Please check the network, phone number and amount before proceeding.":"Biko lelee netwọkụ, nọmba ekwentị na ego tupu ịga n'ihu.",
    "Yes, buy airtime":"Ee, zụta airtime"
  });
  Object.assign(translations.ar, {
    "Financial & activity overview":"نظرة عامة على الشؤون المالية والنشاط",
    "Key figures and recent records from your account.":"أهم الأرقام والسجلات الحديثة في حسابك.",
    "View all transactions →":"عرض جميع المعاملات →",
    "Recent money in":"الأموال الواردة مؤخرًا",
    "Credits in the transactions shown below":"الإيداعات ضمن المعاملات المعروضة أدناه",
    "Recent money out":"الأموال الصادرة مؤخرًا",
    "Debits in the transactions shown below":"الخصومات ضمن المعاملات المعروضة أدناه",
    "Order records":"سجلات الطلبات",
    "Orders currently loaded":"الطلبات المحمّلة حاليًا",
    "Wallet records":"سجلات المحفظة",
    "Active requests":"الطلبات النشطة",
    "Orders still in progress":"الطلبات التي لا تزال قيد التنفيذ",
    "Wallet statement & transaction records":"كشف المحفظة وسجلات المعاملات",
    "Orders & service request records":"سجلات الطلبات وطلبات الخدمة",
    "Wallet summary":"ملخص المحفظة",
    "Recent orders":"الطلبات الأخيرة",
    "Continue shopping →":"متابعة التسوق →",
    "Loading your order history…":"جارٍ تحميل سجل طلباتك…",
    "Load more orders":"تحميل المزيد من الطلبات",
    "Checking secure wallet service…":"جارٍ التحقق من خدمة المحفظة الآمنة…",
    "1. Choose your network":"1. اختر شبكتك",
    "2. Choose amount":"2. اختر المبلغ",
    "Tap an amount below, or enter a different amount.":"اضغط على مبلغ أدناه أو أدخل مبلغًا آخر.",
    "Another amount (optional)":"مبلغ آخر (اختياري)",
    "3. Recipient phone number":"3. رقم هاتف المستلم",
    "Review airtime purchase":"مراجعة شراء الرصيد",
    "Confirm airtime purchase":"تأكيد شراء الرصيد",
    "Please check the network, phone number and amount before proceeding.":"يرجى التحقق من الشبكة ورقم الهاتف والمبلغ قبل المتابعة.",
    "Yes, buy airtime":"نعم، اشترِ رصيدًا"
  });


  // Customer account and Unique Services page-level coverage. These remain
  // exact-phrase display translations; account identifiers and live data are untouched.
  Object.assign(translations.fr, {
    "Restoring your secure ARFTECH session…":"Restauration de votre session ARFTECH sécurisée…",
    "Checking whether you are already signed in.":"Vérification de votre connexion…",
    "ARFTECH / CUSTOMER ACCESS":"ARFTECH / ACCÈS CLIENT",
    "Your account.":"Votre compte.",
    "Your connected services.":"Vos services connectés.",
    "Sign in or create your ARFTECH customer account. Use email and password or continue with Google. You can browse the Store and Services without signing in.":"Connectez-vous ou créez votre compte client ARFTECH. Utilisez votre adresse e-mail et votre mot de passe ou continuez avec Google. Vous pouvez parcourir la boutique et les services sans vous connecter.",
    "Full name (for new accounts)":"Nom complet (pour les nouveaux comptes)",
    "Sign in with your verified email and password or continue with Google. Your customer identity is separate from ARFTECH staff administration.":"Connectez-vous avec votre adresse e-mail vérifiée et votre mot de passe, ou continuez avec Google. Votre identité client est distincte de l’administration du personnel ARFTECH.",
    "Checking account…":"Vérification du compte…",
    "YOUR ACCOUNT AT A GLANCE":"APERÇU DE VOTRE COMPTE",
    "Loading verified balance…":"Chargement du solde vérifié…",
    "Posted transactions":"Transactions comptabilisées",
    "Figures update from your authenticated ARFTECH account. Money in/out reflects the transaction records loaded for this view, not an all-time accounting statement.":"Les chiffres sont mis à jour depuis votre compte ARFTECH authentifié. Les entrées et sorties correspondent aux transactions chargées dans cette vue, et non à un relevé comptable global.",
    "Purchase MTN, Airtel, Glo or 9mobile airtime using your available ARFTECH Wallet balance. Check the phone number before confirming.":"Achetez du crédit MTN, Airtel, Glo ou 9mobile avec le solde disponible de votre portefeuille ARFTECH. Vérifiez le numéro avant de confirmer.",
    "Buy mobile data":"Acheter des données mobiles",
    "View current MTN, Airtel, Glo and 9mobile data bundles and their live prices. Catalogue retrieval does not use wallet funds.":"Consultez les forfaits de données MTN, Airtel, Glo et 9mobile ainsi que leurs prix en direct. La consultation du catalogue n’utilise pas les fonds du portefeuille.",
    "Data bundles will load when you open this section.":"Les forfaits de données seront chargés à l’ouverture de cette section.",
    "Data catalogues load when you open this section.":"Les catalogues de données se chargent à l’ouverture de cette section.",
    "Choose a network to browse its current plans. Select a plan to purchase securely with your ARFTECH Wallet. The provider price is checked again before checkout.":"Choisissez un réseau pour consulter ses forfaits actuels. Sélectionnez un forfait pour l’acheter en toute sécurité avec votre portefeuille ARFTECH. Le prix du fournisseur est vérifié à nouveau avant le paiement.",
    "Find the service you need. You will review details before any purchase.":"Trouvez le service dont vous avez besoin. Vous pourrez vérifier les détails avant tout achat.",
    "Recharge a mobile line":"Recharger une ligne mobile",
    "Compare available plans":"Comparer les forfaits disponibles",
    "Explore products and supplies":"Découvrir les produits et équipements",
    "Explore available services":"Découvrir les services disponibles",
    "No matching category. Try another search.":"Aucune catégorie correspondante. Essayez une autre recherche.",
    "ARFTECH CUSTOMER ACCOUNT":"COMPTE CLIENT ARFTECH",
    "Review your account details or sign out securely.":"Consultez les informations de votre compte ou déconnectez-vous en toute sécurité.",
    "Signed in securely with Google":"Connecté en toute sécurité avec Google",
    "Your customer identity is separate from ARFTECH staff administration.":"Votre identité client est distincte de l’administration du personnel ARFTECH.",
    "More ways to move.":"Plus de façons de se déplacer.",
    "More ways to grow.":"Plus de façons de progresser.",
    "Travel, dining, learning and local services — thoughtfully connected in one place.":"Voyage, restauration, formation et services locaux — réunis avec soin au même endroit.",
    "Future service directory":"Répertoire de services à venir",
    "Designed for mobile and desktop":"Conçu pour mobile et ordinateur",
    "EXPLORE UNIQUE SERVICES":"DÉCOUVRIR UNIQUE SERVICES",
    "What would you like to do?":"Que souhaitez-vous faire ?",
    "Tap any category to see what is planned. All categories are previews for future services.":"Touchez une catégorie pour découvrir les projets. Toutes les catégories présentent des services futurs.",
    "Book a Flight":"Réserver un vol",
    "Domestic and international flights":"Vols nationaux et internationaux",
    "Plan Your Travel":"Planifier votre voyage",
    "Discover Restaurants":"Découvrir les restaurants",
    "Digital Training & Certification":"Formation numérique et certification",
    "Careers & Opportunities":"Carrières et opportunités",
    "Find a Skilled Professional":"Trouver un professionnel qualifié",
    "My Requests & Bookings":"Mes demandes et réservations",
    "More Unique Services":"Plus de services Unique",
    "A preview of what is coming.":"Aperçu des nouveautés à venir.",
    "These categories do not accept bookings, job applications, CV uploads or service requests yet. Existing digital products and services remain in ARFTECH Digital Services.":"Ces catégories n’acceptent pas encore les réservations, candidatures, téléversements de CV ou demandes de service. Les produits et services numériques existants restent disponibles dans ARFTECH Digital Services.",
    "One destination. More possibilities.":"Une destination. Plus de possibilités.",
    "Unique Services will be introduced in phases, beginning with carefully selected services and locations.":"Unique Services sera lancé par étapes, en commençant par des services et des lieux soigneusement sélectionnés.",
    "Explore Unique Store ↗":"Découvrir Unique Store ↗"
  });
  Object.assign(translations.ha, {
    "Restoring your secure ARFTECH session…":"Ana dawo da zaman ARFTECH ɗinka mai tsaro…",
    "Checking whether you are already signed in.":"Ana duba ko ka riga ka shiga.",
    "ARFTECH / CUSTOMER ACCESS":"ARFTECH / SHIGAR ABOKIN CINIKI",
    "Your account.":"Asusunka.",
    "Your connected services.":"Ayyukan da aka haɗa da kai.",
    "Sign in or create your ARFTECH customer account. Use email and password or continue with Google. You can browse the Store and Services without signing in.":"Shiga ko ƙirƙiri asusun abokin ciniki na ARFTECH. Yi amfani da imel da kalmar sirri ko ci gaba da Google. Za ka iya duba Shago da Ayyuka ba tare da shiga ba.",
    "Full name (for new accounts)":"Cikakken suna (ga sababbin asusu)",
    "Sign in with your verified email and password or continue with Google. Your customer identity is separate from ARFTECH staff administration.":"Shiga da imel ɗinka da aka tabbatar da kalmar sirri ko ci gaba da Google. Bayanan abokin cinikinka sun bambanta da na ma'aikatan ARFTECH.",
    "Checking account…":"Ana duba asusu…",
    "YOUR ACCOUNT AT A GLANCE":"TAKAITACCEN ASUSUNKA",
    "Loading verified balance…":"Ana loda tabbataccen kuɗi…",
    "Posted transactions":"Mu'amalolin da aka kammala",
    "Figures update from your authenticated ARFTECH account. Money in/out reflects the transaction records loaded for this view, not an all-time accounting statement.":"Lambobin suna sabuntawa daga asusun ARFTECH ɗinka. Kuɗin shiga da fita suna nuna bayanan mu'amalolin da aka loda a wannan shafi, ba cikakken tarihin lissafi ba.",
    "Purchase MTN, Airtel, Glo or 9mobile airtime using your available ARFTECH Wallet balance. Check the phone number before confirming.":"Sayi katin MTN, Airtel, Glo ko 9mobile ta amfani da kuɗin ARFTECH Wallet ɗinka. Duba lambar waya kafin tabbatarwa.",
    "View current MTN, Airtel, Glo and 9mobile data bundles and their live prices. Catalogue retrieval does not use wallet funds.":"Duba kunshin intanet na MTN, Airtel, Glo da 9mobile da farashinsu na yanzu. Duba kundin ba ya amfani da kuɗin walat.",
    "Data bundles will load when you open this section.":"Za a loda kunshin intanet idan ka buɗe wannan sashe.",
    "Data catalogues load when you open this section.":"Ana loda kundin intanet idan ka buɗe wannan sashe.",
    "Choose a network to browse its current plans. Select a plan to purchase securely with your ARFTECH Wallet. The provider price is checked again before checkout.":"Zaɓi hanyar sadarwa don duba kunshin da ake da su. Zaɓi kunshi don saya cikin tsaro da ARFTECH Wallet. Za a sake duba farashin mai samarwa kafin biya.",
    "Find the service you need. You will review details before any purchase.":"Nemo sabis ɗin da kake buƙata. Za ka duba bayanai kafin saye.",
    "Recharge a mobile line":"Saka kuɗin katin waya",
    "Compare available plans":"Kwatanta kunshin da ake da su",
    "Explore products and supplies":"Duba kaya da kayan aiki",
    "Explore available services":"Duba ayyukan da ake da su",
    "No matching category. Try another search.":"Ba a sami rukuni da ya dace ba. Gwada wani bincike.",
    "ARFTECH CUSTOMER ACCOUNT":"ASUSUN ABOKIN CINIKI NA ARFTECH",
    "Review your account details or sign out securely.":"Duba bayanan asusunka ko fita cikin tsaro.",
    "Signed in securely with Google":"An shiga cikin tsaro ta Google",
    "Your customer identity is separate from ARFTECH staff administration.":"Bayanan abokin cinikinka sun bambanta da na ma'aikatan ARFTECH.",
    "More ways to move.":"Ƙarin hanyoyin tafiya.",
    "More ways to grow.":"Ƙarin hanyoyin bunƙasa.",
    "Travel, dining, learning and local services — thoughtfully connected in one place.":"Tafiya, abinci, koyo da ayyukan kusa — an haɗa su a wuri guda cikin tsari.",
    "Future service directory":"Jerin ayyukan da za su zo",
    "Designed for mobile and desktop":"An tsara don waya da kwamfuta",
    "EXPLORE UNIQUE SERVICES":"BINCİKA UNIQUE SERVICES",
    "What would you like to do?":"Me kake son yi?",
    "Tap any category to see what is planned. All categories are previews for future services.":"Taɓa kowane rukuni don ganin abin da ake shiryawa. Duk rukunan samfura ne na ayyukan gaba.",
    "Book a Flight":"Yi ajiyar jirgi",
    "Domestic and international flights":"Jiragen cikin gida da na ƙasashen waje",
    "Plan Your Travel":"Shirya tafiyarka",
    "Discover Restaurants":"Gano gidajen cin abinci",
    "Digital Training & Certification":"Koyon fasahar dijital da takardar shaida",
    "Careers & Opportunities":"Ayyukan yi da damammaki",
    "Find a Skilled Professional":"Nemo ƙwararren mai sana'a",
    "My Requests & Bookings":"Buƙatu da ajiyoyina",
    "More Unique Services":"Ƙarin Ayyukan Unique",
    "A preview of what is coming.":"Samfurin abin da ke zuwa.",
    "These categories do not accept bookings, job applications, CV uploads or service requests yet. Existing digital products and services remain in ARFTECH Digital Services.":"Waɗannan rukunan ba sa karɓar ajiyar wuri, neman aiki, loda CV ko buƙatun sabis tukuna. Kayayyaki da ayyukan dijital na yanzu suna nan a ARFTECH Digital Services.",
    "One destination. More possibilities.":"Wuri guda. Ƙarin damammaki.",
    "Unique Services will be introduced in phases, beginning with carefully selected services and locations.":"Za a gabatar da Unique Services a matakai, farawa da ayyuka da wurare da aka zaɓa a hankali.",
    "Explore Unique Store ↗":"Duba Unique Store ↗"
  });
  Object.assign(translations.yo, {
    "Restoring your secure ARFTECH session…":"A ń dá ìpàdé ARFTECH rẹ tó ní ààbò padà…",
    "Checking whether you are already signed in.":"A ń ṣàyẹ̀wò bóyá o ti wọlé tẹ́lẹ̀.",
    "ARFTECH / CUSTOMER ACCESS":"ARFTECH / WÍWỌLÉ ONÍBÀÁRÀ",
    "Your account.":"Àkọọ́lẹ̀ rẹ.",
    "Your connected services.":"Àwọn iṣẹ́ tó sopọ̀ mọ́ ọ.",
    "Sign in or create your ARFTECH customer account. Use email and password or continue with Google. You can browse the Store and Services without signing in.":"Wọlé tàbí ṣẹ̀dá àkọọ́lẹ̀ oníbàárà ARFTECH rẹ. Lo í-meèlì àti ọ̀rọ̀ aṣínà tàbí tẹ̀síwájú pẹ̀lú Google. O lè wo Ilé-ìtajà àti Àwọn Iṣẹ́ láì wọlé.",
    "Full name (for new accounts)":"Orúkọ kíkún (fún àkọọ́lẹ̀ tuntun)",
    "Sign in with your verified email and password or continue with Google. Your customer identity is separate from ARFTECH staff administration.":"Wọlé pẹ̀lú í-meèlì tí a ti jẹ́rìí àti ọ̀rọ̀ aṣínà rẹ tàbí tẹ̀síwájú pẹ̀lú Google. Ìdánimọ̀ oníbàárà rẹ yàtọ̀ sí ìṣàkóso òṣìṣẹ́ ARFTECH.",
    "Checking account…":"A ń ṣàyẹ̀wò àkọọ́lẹ̀…",
    "YOUR ACCOUNT AT A GLANCE":"ÀKÓTÁN ÀKỌỌ́LẸ̀ RẸ",
    "Loading verified balance…":"A ń ṣí ìwọ̀ntúnwọ̀nsì tí a jẹ́rìí…",
    "Posted transactions":"Àwọn ìṣòwò tí a ti parí",
    "Figures update from your authenticated ARFTECH account. Money in/out reflects the transaction records loaded for this view, not an all-time accounting statement.":"Àwọn nọ́ńbà ń yí padà láti inú àkọọ́lẹ̀ ARFTECH rẹ tí o ti wọlé sí. Owó tó wọlé àti tó jáde dúró fún àwọn àkọsílẹ̀ ìṣòwò tí a kó sínú ojú ìwé yìí, kì í ṣe gbogbo àkọsílẹ̀ ìṣirò owó.",
    "Purchase MTN, Airtel, Glo or 9mobile airtime using your available ARFTECH Wallet balance. Check the phone number before confirming.":"Ra kírẹ́dí MTN, Airtel, Glo tàbí 9mobile pẹ̀lú owó tó wà nínú ARFTECH Wallet rẹ. Ṣàyẹ̀wò nọ́ńbà fóònù kí o tó fọwọ́ sí i.",
    "View current MTN, Airtel, Glo and 9mobile data bundles and their live prices. Catalogue retrieval does not use wallet funds.":"Wo àwọn ètò dátà MTN, Airtel, Glo àti 9mobile àti iye owó wọn lọ́wọ́lọ́wọ́. Wíwo àkójọ náà kò lo owó àpamọ́ rẹ.",
    "Data bundles will load when you open this section.":"Àwọn ètò dátà yóò ṣí nígbà tí o bá ṣí apá yìí.",
    "Data catalogues load when you open this section.":"Àwọn àkójọ dátà yóò ṣí nígbà tí o bá ṣí apá yìí.",
    "Choose a network to browse its current plans. Select a plan to purchase securely with your ARFTECH Wallet. The provider price is checked again before checkout.":"Yan nẹ́tíwọ́ọ̀kì láti wo àwọn ètò rẹ̀. Yan ètò kan láti rà á ní ààbò pẹ̀lú ARFTECH Wallet rẹ. A ó tún ṣàyẹ̀wò iye owó olùpèsè kí o tó sanwó.",
    "Find the service you need. You will review details before any purchase.":"Wá iṣẹ́ tí o nílò. O ó ṣàyẹ̀wò àlàyé kí o tó ra ohunkóhun.",
    "Recharge a mobile line":"Fi owó kún fóònù",
    "Compare available plans":"Fi àwọn ètò tó wà wé ara wọn",
    "Explore products and supplies":"Ṣàwárí ọjà àti ohun èlò",
    "Explore available services":"Ṣàwárí àwọn iṣẹ́ tó wà",
    "No matching category. Try another search.":"Kò sí ẹ̀ka tó bá mu. Gbìyànjú ìwádìí mìíràn.",
    "ARFTECH CUSTOMER ACCOUNT":"ÀKỌỌ́LẸ̀ ONÍBÀÁRÀ ARFTECH",
    "Review your account details or sign out securely.":"Ṣàyẹ̀wò àlàyé àkọọ́lẹ̀ rẹ tàbí jáde ní ààbò.",
    "Signed in securely with Google":"O ti wọlé ní ààbò pẹ̀lú Google",
    "Your customer identity is separate from ARFTECH staff administration.":"Ìdánimọ̀ oníbàárà rẹ yàtọ̀ sí ìṣàkóso òṣìṣẹ́ ARFTECH.",
    "More ways to move.":"Àwọn ọ̀nà púpọ̀ sí i láti rìn.",
    "More ways to grow.":"Àwọn ọ̀nà púpọ̀ sí i láti dàgbàsókè.",
    "Travel, dining, learning and local services — thoughtfully connected in one place.":"Ìrìnàjò, oúnjẹ, ẹ̀kọ́ àti iṣẹ́ agbègbè — tí a so pọ̀ dáadáa ní ibi kan.",
    "Future service directory":"Àkójọ iṣẹ́ ọjọ́ iwájú",
    "Designed for mobile and desktop":"A ṣe é fún fóònù àti kọ̀ǹpútà",
    "EXPLORE UNIQUE SERVICES":"ṢÀWÁRÍ UNIQUE SERVICES",
    "What would you like to do?":"Kí ni o fẹ́ ṣe?",
    "Tap any category to see what is planned. All categories are previews for future services.":"Tẹ ẹ̀ka èyíkéyìí láti wo ohun tí a ń gbèrò. Gbogbo ẹ̀ka jẹ́ àfihàn iṣẹ́ ọjọ́ iwájú.",
    "Book a Flight":"Ṣe ìforúkọsílẹ̀ ọkọ̀ òfurufú",
    "Domestic and international flights":"Àwọn ọkọ̀ òfurufú inú orílẹ̀-èdè àti ti òkèèrè",
    "Plan Your Travel":"Gbé ètò ìrìnàjò rẹ kalẹ̀",
    "Discover Restaurants":"Ṣàwárí àwọn ilé oúnjẹ",
    "Digital Training & Certification":"Ìkẹ́kọ̀ọ́ ẹ̀rọ ayélujára àti ìwé-ẹ̀rí",
    "Careers & Opportunities":"Iṣẹ́ àti àǹfààní",
    "Find a Skilled Professional":"Wá amòye iṣẹ́ ọwọ́",
    "My Requests & Bookings":"Àwọn ìbéèrè àti ìforúkọsílẹ̀ mi",
    "More Unique Services":"Àwọn Iṣẹ́ Unique sí i",
    "A preview of what is coming.":"Àfihàn ohun tó ń bọ̀.",
    "These categories do not accept bookings, job applications, CV uploads or service requests yet. Existing digital products and services remain in ARFTECH Digital Services.":"Àwọn ẹ̀ka wọ̀nyí kò tíì gba ìforúkọsílẹ̀, ìbéèrè iṣẹ́, fífi CV ránṣẹ́ tàbí ìbéèrè iṣẹ́. Àwọn ọjà àti iṣẹ́ ẹ̀rọ ayélujára tó wà ṣì wà ní ARFTECH Digital Services.",
    "One destination. More possibilities.":"Ibùdó kan. Àǹfààní púpọ̀ sí i.",
    "Unique Services will be introduced in phases, beginning with carefully selected services and locations.":"A ó ṣe ìfilọ́lẹ̀ Unique Services ní ìpele, bẹ̀rẹ̀ pẹ̀lú àwọn iṣẹ́ àti ibi tí a ti yan dáadáa.",
    "Explore Unique Store ↗":"Ṣàwárí Unique Store ↗"
  });
  Object.assign(translations.ig, {
    "Restoring your secure ARFTECH session…":"A na-eweghachite nnọkọ ARFTECH gị echekwara…",
    "Checking whether you are already signed in.":"A na-enyocha ma ị banyela.",
    "ARFTECH / CUSTOMER ACCESS":"ARFTECH / NBANYE ONYE AHỊA",
    "Your account.":"Akaụntụ gị.",
    "Your connected services.":"Ọrụ ndị ejikọrọ na gị.",
    "Sign in or create your ARFTECH customer account. Use email and password or continue with Google. You can browse the Store and Services without signing in.":"Banye ma ọ bụ mepụta akaụntụ ndị ahịa ARFTECH gị. Jiri email na paswọọdụ ma ọ bụ gaa n'ihu na Google. Ị nwere ike ilele Ụlọ Ahịa na Ọrụ n'enweghị nbanye.",
    "Full name (for new accounts)":"Aha zuru ezu (maka akaụntụ ọhụrụ)",
    "Sign in with your verified email and password or continue with Google. Your customer identity is separate from ARFTECH staff administration.":"Jiri email gị akwadoro na paswọọdụ banye ma ọ bụ gaa n'ihu na Google. Njirimara ndị ahịa gị dị iche na njikwa ndị ọrụ ARFTECH.",
    "Checking account…":"A na-enyocha akaụntụ…",
    "YOUR ACCOUNT AT A GLANCE":"NKỌWA AKAỤNTỤ GỊ",
    "Loading verified balance…":"A na-ebudata ego akwadoro…",
    "Posted transactions":"Azụmahịa emechara",
    "Figures update from your authenticated ARFTECH account. Money in/out reflects the transaction records loaded for this view, not an all-time accounting statement.":"Ọnụọgụ na-emelite site na akaụntụ ARFTECH gị abanyela. Ego batara na nke pụrụ na-egosi ndekọ azụmahịa ebugoro maka nlele a, ọ bụghị nkwupụta ndekọ ego oge niile.",
    "Purchase MTN, Airtel, Glo or 9mobile airtime using your available ARFTECH Wallet balance. Check the phone number before confirming.":"Jiri ego dị na ARFTECH Wallet gị zụta airtime MTN, Airtel, Glo ma ọ bụ 9mobile. Lelee nọmba ekwentị tupu ịkwado.",
    "View current MTN, Airtel, Glo and 9mobile data bundles and their live prices. Catalogue retrieval does not use wallet funds.":"Lee ngwugwu data MTN, Airtel, Glo na 9mobile dị ugbu a na ọnụahịa ha. Ilele katalọgụ anaghị eji ego obere akpa.",
    "Data bundles will load when you open this section.":"A ga-ebudata ngwugwu data mgbe ị mepere ngalaba a.",
    "Data catalogues load when you open this section.":"Katalọgụ data na-ebudata mgbe ị mepere ngalaba a.",
    "Choose a network to browse its current plans. Select a plan to purchase securely with your ARFTECH Wallet. The provider price is checked again before checkout.":"Họrọ netwọkụ ka ị hụ atụmatụ ya dị ugbu a. Họrọ atụmatụ ka ị jiri ARFTECH Wallet zụta ya n'enweghị nsogbu. A ga-enyocha ọnụahịa onye na-eweta ọrụ ọzọ tupu ịkwụ ụgwọ.",
    "Find the service you need. You will review details before any purchase.":"Chọta ọrụ ịchọrọ. Ị ga-enyocha nkọwa tupu ịzụrụ ihe ọ bụla.",
    "Recharge a mobile line":"Tinye ego na ekwentị",
    "Compare available plans":"Tụlee atụmatụ ndị dị",
    "Explore products and supplies":"Chọgharịa ngwaahịa na akụrụngwa",
    "Explore available services":"Chọgharịa ọrụ ndị dị",
    "No matching category. Try another search.":"Enweghị ngalaba dabara adaba. Nwaa ọchụchọ ọzọ.",
    "ARFTECH CUSTOMER ACCOUNT":"AKAỤNTỤ ONYE AHỊA ARFTECH",
    "Review your account details or sign out securely.":"Lelee nkọwa akaụntụ gị ma ọ bụ pụọ n'enweghị nsogbu.",
    "Signed in securely with Google":"Iji Google banye n'enweghị nsogbu",
    "Your customer identity is separate from ARFTECH staff administration.":"Njirimara ndị ahịa gị dị iche na njikwa ndị ọrụ ARFTECH.",
    "More ways to move.":"Ụzọ ndị ọzọ isi gaa.",
    "More ways to grow.":"Ụzọ ndị ọzọ isi too.",
    "Travel, dining, learning and local services — thoughtfully connected in one place.":"Njem, nri, mmụta na ọrụ mpaghara — ejikọrọ nke ọma n'otu ebe.",
    "Future service directory":"Ndepụta ọrụ ga-abịa",
    "Designed for mobile and desktop":"E mere ya maka ekwentị na kọmputa",
    "EXPLORE UNIQUE SERVICES":"CHỌGHARỊ UNIQUE SERVICES",
    "What would you like to do?":"Kedu ihe ị ga-achọ ime?",
    "Tap any category to see what is planned. All categories are previews for future services.":"Pịa ngalaba ọ bụla ka ịhụ ihe a na-eme atụmatụ. Ngalaba niile bụ nlele ọrụ ga-abịa.",
    "Book a Flight":"Debe njem ụgbọelu",
    "Domestic and international flights":"Njem ụgbọelu n'ime obodo na mba ọzọ",
    "Plan Your Travel":"Hazie njem gị",
    "Discover Restaurants":"Chọpụta ụlọ oriri na ọṅụṅụ",
    "Digital Training & Certification":"Ọzụzụ dijitalụ na asambodo",
    "Careers & Opportunities":"Ọrụ na ohere",
    "Find a Skilled Professional":"Chọta ọkachamara",
    "My Requests & Bookings":"Arịrịọ na ndoputa m",
    "More Unique Services":"Ọrụ Unique ndị ọzọ",
    "A preview of what is coming.":"Nlele ihe na-abịa.",
    "These categories do not accept bookings, job applications, CV uploads or service requests yet. Existing digital products and services remain in ARFTECH Digital Services.":"Ngalaba ndị a anabatabeghị ndoputa, ngwa ọrụ, nbudata CV ma ọ bụ arịrịọ ọrụ. Ngwaahịa na ọrụ dijitalụ dị ugbu a ka dị na ARFTECH Digital Services.",
    "One destination. More possibilities.":"Otu ebe. Ohere ndị ọzọ.",
    "Unique Services will be introduced in phases, beginning with carefully selected services and locations.":"A ga-ewebata Unique Services n'ọkwa, malite na ọrụ na ebe ahọpụtara nke ọma.",
    "Explore Unique Store ↗":"Chọgharịa Unique Store ↗"
  });
  Object.assign(translations.ar, {
    "Restoring your secure ARFTECH session…":"جارٍ استعادة جلسة ARFTECH الآمنة…",
    "Checking whether you are already signed in.":"جارٍ التحقق مما إذا كنت قد سجلت الدخول بالفعل.",
    "ARFTECH / CUSTOMER ACCESS":"ARFTECH / دخول العملاء",
    "Your account.":"حسابك.",
    "Your connected services.":"خدماتك المتصلة.",
    "Sign in or create your ARFTECH customer account. Use email and password or continue with Google. You can browse the Store and Services without signing in.":"سجّل الدخول أو أنشئ حساب عميل ARFTECH. استخدم البريد الإلكتروني وكلمة المرور أو تابع باستخدام Google. يمكنك تصفح المتجر والخدمات دون تسجيل الدخول.",
    "Full name (for new accounts)":"الاسم الكامل (للحسابات الجديدة)",
    "Sign in with your verified email and password or continue with Google. Your customer identity is separate from ARFTECH staff administration.":"سجّل الدخول باستخدام بريدك الإلكتروني المؤكد وكلمة المرور أو تابع باستخدام Google. هوية العميل منفصلة عن إدارة موظفي ARFTECH.",
    "Checking account…":"جارٍ التحقق من الحساب…",
    "YOUR ACCOUNT AT A GLANCE":"نظرة عامة على حسابك",
    "Loading verified balance…":"جارٍ تحميل الرصيد المؤكد…",
    "Posted transactions":"المعاملات المسجلة",
    "Figures update from your authenticated ARFTECH account. Money in/out reflects the transaction records loaded for this view, not an all-time accounting statement.":"يتم تحديث الأرقام من حساب ARFTECH الموثق. تعكس الأموال الواردة والصادرة سجلات المعاملات المحمّلة لهذا العرض، وليس كشفًا محاسبيًا شاملًا لكل الفترات.",
    "Purchase MTN, Airtel, Glo or 9mobile airtime using your available ARFTECH Wallet balance. Check the phone number before confirming.":"اشترِ رصيد MTN أو Airtel أو Glo أو 9mobile باستخدام رصيد محفظة ARFTECH المتاح. تحقق من رقم الهاتف قبل التأكيد.",
    "View current MTN, Airtel, Glo and 9mobile data bundles and their live prices. Catalogue retrieval does not use wallet funds.":"اعرض باقات بيانات MTN وAirtel وGlo و9mobile الحالية وأسعارها المباشرة. لا يستخدم استعراض الكتالوج أموال المحفظة.",
    "Data bundles will load when you open this section.":"سيتم تحميل باقات البيانات عند فتح هذا القسم.",
    "Data catalogues load when you open this section.":"يتم تحميل كتالوجات البيانات عند فتح هذا القسم.",
    "Choose a network to browse its current plans. Select a plan to purchase securely with your ARFTECH Wallet. The provider price is checked again before checkout.":"اختر شبكة لاستعراض باقاتها الحالية. اختر باقة للشراء بأمان باستخدام محفظة ARFTECH. تتم إعادة التحقق من سعر المزود قبل الدفع.",
    "Find the service you need. You will review details before any purchase.":"اعثر على الخدمة التي تحتاجها. ستراجع التفاصيل قبل أي عملية شراء.",
    "Recharge a mobile line":"شحن خط هاتف محمول",
    "Compare available plans":"قارن الباقات المتاحة",
    "Explore products and supplies":"استكشف المنتجات والمستلزمات",
    "Explore available services":"استكشف الخدمات المتاحة",
    "No matching category. Try another search.":"لا توجد فئة مطابقة. جرّب بحثًا آخر.",
    "ARFTECH CUSTOMER ACCOUNT":"حساب عميل ARFTECH",
    "Review your account details or sign out securely.":"راجع تفاصيل حسابك أو سجّل الخروج بأمان.",
    "Signed in securely with Google":"تم تسجيل الدخول بأمان باستخدام Google",
    "Your customer identity is separate from ARFTECH staff administration.":"هوية العميل منفصلة عن إدارة موظفي ARFTECH.",
    "More ways to move.":"طرق أكثر للتنقل.",
    "More ways to grow.":"طرق أكثر للنمو.",
    "Travel, dining, learning and local services — thoughtfully connected in one place.":"السفر والطعام والتعلم والخدمات المحلية — مترابطة بعناية في مكان واحد.",
    "Future service directory":"دليل الخدمات المستقبلية",
    "Designed for mobile and desktop":"مصمم للهاتف والكمبيوتر",
    "EXPLORE UNIQUE SERVICES":"استكشف UNIQUE SERVICES",
    "What would you like to do?":"ما الذي ترغب في القيام به؟",
    "Tap any category to see what is planned. All categories are previews for future services.":"اضغط على أي فئة لمعرفة المخطط له. جميع الفئات معاينات لخدمات مستقبلية.",
    "Book a Flight":"احجز رحلة طيران",
    "Domestic and international flights":"رحلات داخلية ودولية",
    "Plan Your Travel":"خطط لرحلتك",
    "Discover Restaurants":"اكتشف المطاعم",
    "Digital Training & Certification":"التدريب الرقمي والشهادات",
    "Careers & Opportunities":"الوظائف والفرص",
    "Find a Skilled Professional":"اعثر على متخصص ماهر",
    "My Requests & Bookings":"طلباتي وحجوزاتي",
    "More Unique Services":"المزيد من خدمات Unique",
    "A preview of what is coming.":"لمحة عما هو قادم.",
    "These categories do not accept bookings, job applications, CV uploads or service requests yet. Existing digital products and services remain in ARFTECH Digital Services.":"لا تقبل هذه الفئات الحجوزات أو طلبات التوظيف أو تحميل السير الذاتية أو طلبات الخدمة حتى الآن. تظل المنتجات والخدمات الرقمية الحالية متاحة في ARFTECH Digital Services.",
    "One destination. More possibilities.":"وجهة واحدة. إمكانات أكثر.",
    "Unique Services will be introduced in phases, beginning with carefully selected services and locations.":"سيتم تقديم Unique Services على مراحل، بدءًا بخدمات ومواقع مختارة بعناية.",
    "Explore Unique Store ↗":"استكشف Unique Store ↗"
  });

  // Arabic layouts mirror directional dashboard elements while preserving
  // logical reading order and the mobile horizontal navigation treatment.
  
  // Shared customer-interface vocabulary used across the Store, account and services.
  // Page-specific phrases remain in the language dictionaries above.
  const sharedTerms = {
    fr: {"Home":"Accueil","Store":"Boutique","Digital Service":"Service numérique","Notifications":"Notifications","Profile":"Profil","Settings":"Paramètres","Search":"Rechercher","Filter":"Filtrer","Sort by":"Trier par","View details":"Voir les détails","Details":"Détails","Continue":"Continuer","Submit":"Envoyer","Update":"Mettre à jour","Delete":"Supprimer","Remove":"Retirer","Edit":"Modifier","Yes":"Oui","No":"Non","OK":"OK","Done":"Terminé","Retry":"Réessayer","Error":"Erreur","Success":"Réussite","Warning":"Avertissement","Required":"Obligatoire","Optional":"Facultatif","Select an option":"Sélectionner une option","Choose file":"Choisir un fichier","No results found":"Aucun résultat trouvé","Please wait":"Veuillez patienter","Something went wrong":"Une erreur s’est produite","Network error":"Erreur réseau","Try again later":"Réessayez plus tard","First name":"Prénom","Last name":"Nom","Email":"E-mail","Message":"Message","Description":"Description","Amount":"Montant","Date":"Date","Status":"Statut","Pending":"En attente","Successful":"Réussi","Failed":"Échoué","Processing":"En cours de traitement","Available":"Disponible","Unavailable":"Indisponible","Notifications":"Notifications","Mark as read":"Marquer comme lu","View all":"Tout afficher","Language":"Langue"},
    ha: {"Home":"Gida","Store":"Shago","Digital Service":"Sabis na Dijital","Notifications":"Sanarwa","Profile":"Bayanan asusu","Settings":"Saituna","Search":"Nema","Filter":"Tace","Sort by":"Jera bisa","View details":"Duba cikakkun bayanai","Details":"Cikakkun bayanai","Continue":"Ci gaba","Submit":"Aika","Update":"Sabunta","Delete":"Goge","Remove":"Cire","Edit":"Gyara","Yes":"Eh","No":"A'a","OK":"To","Done":"An gama","Retry":"Sake gwadawa","Error":"Kuskure","Success":"Nasara","Warning":"Gargadi","Required":"Dole ne","Optional":"Ba dole ba","Select an option":"Zaɓi wani zaɓi","Choose file":"Zaɓi fayil","No results found":"Ba a sami sakamako ba","Please wait":"Da fatan za a jira","Something went wrong":"Wani abu ya samu matsala","Network error":"Kuskuren hanyar sadarwa","Try again later":"Sake gwadawa daga baya","First name":"Suna","Last name":"Sunan iyali","Email":"Imel","Message":"Saƙo","Description":"Bayani","Amount":"Adadi","Date":"Kwanan wata","Status":"Matsayi","Pending":"Yana jira","Successful":"Ya yi nasara","Failed":"Ya gaza","Processing":"Ana aiwatarwa","Available":"Akwai","Unavailable":"Babu","Mark as read":"Alama a matsayin an karanta","View all":"Duba duka","Language":"Harshe"},
    yo: {"Home":"Ilé","Store":"Ṣọ́ọ̀bù","Digital Service":"Iṣẹ́ Díjítà","Notifications":"Àwọn ìfitónilétí","Profile":"Profaili","Settings":"Ètò","Search":"Wá","Filter":"Àlẹ̀mọ́","Sort by":"Tò nípa","View details":"Wo àlàyé","Details":"Àlàyé","Continue":"Tẹ̀síwájú","Submit":"Fi ránṣẹ́","Update":"Ṣe àtúnṣe","Delete":"Pa rẹ́","Remove":"Yọ kúrò","Edit":"Ṣàtúnṣe","Yes":"Bẹ́ẹ̀ni","No":"Rárá","Done":"Ti parí","Retry":"Tún gbìyànjú","Error":"Àṣìṣe","Success":"Àṣeyọrí","Warning":"Ìkìlọ̀","Required":"Ó pọndandan","Optional":"Kì í ṣe dandan","Select an option":"Yan àṣàyàn kan","Choose file":"Yan fáìlì","No results found":"A kò rí èsì kankan","Please wait":"Jọ̀wọ́ dúró","Something went wrong":"Ohun kan ṣẹ̀ṣẹ̀ ṣàṣìṣe","Network error":"Àṣìṣe nẹ́tíwọ́ọ̀kì","Try again later":"Tún gbìyànjú lẹ́yìn náà","First name":"Orúkọ àkọ́kọ́","Last name":"Orúkọ ìdílé","Email":"Í-meèlì","Message":"Ìránṣẹ́","Description":"Àpèjúwe","Amount":"Iye","Date":"Ọjọ́","Status":"Ipò","Pending":"Ń dúró","Successful":"Àṣeyọrí","Failed":"Kùnà","Processing":"Ń ṣiṣẹ́","Available":"Ó wà","Unavailable":"Kò sí","Mark as read":"Sàmì sí i pé a ti kà á","View all":"Wo gbogbo rẹ̀","Language":"Èdè"},
    ig: {"Home":"Ụlọ","Store":"Ụlọ ahịa","Digital Service":"Ọrụ Dijitalụ","Notifications":"Ọkwa","Profile":"Profaịlụ","Settings":"Ntọala","Search":"Chọọ","Filter":"Họrọ","Sort by":"Hazie site na","View details":"Lee nkọwa","Details":"Nkọwa","Continue":"Gaa n'ihu","Submit":"Zipu","Update":"Melite","Delete":"Hichapụ","Remove":"Wepụ","Edit":"Dezie","Yes":"Ee","No":"Mba","Done":"Emechaala","Retry":"Nwaa ọzọ","Error":"Njehie","Success":"Ihe ịga nke ọma","Warning":"Ịdọ aka ná ntị","Required":"Achọrọ ya","Optional":"Ọ bụghị iwu","Select an option":"Họrọ otu nhọrọ","Choose file":"Họrọ faịlụ","No results found":"Ahụghị nsonaazụ","Please wait":"Biko chere","Something went wrong":"Ihe adịghị mma","Network error":"Njehie netwọkụ","Try again later":"Nwaa ọzọ ma emechaa","First name":"Aha mbụ","Last name":"Aha nna","Email":"Ozi-e","Message":"Ozi","Description":"Nkọwa","Amount":"Ọnụọgụ ego","Date":"Ụbọchị","Status":"Ọnọdụ","Pending":"Na-eche","Successful":"Ọ gara nke ọma","Failed":"Ọ dara","Processing":"A na-ahazi ya","Available":"Ọ dị","Unavailable":"Ọ dịghị","Mark as read":"Kaa ya dị ka agụọla","View all":"Lee ha niile","Language":"Asụsụ"},
    ar: {"Home":"الرئيسية","Store":"المتجر","Digital Service":"الخدمات الرقمية","Notifications":"الإشعارات","Profile":"الملف الشخصي","Settings":"الإعدادات","Search":"بحث","Filter":"تصفية","Sort by":"ترتيب حسب","View details":"عرض التفاصيل","Details":"التفاصيل","Continue":"متابعة","Submit":"إرسال","Update":"تحديث","Delete":"حذف","Remove":"إزالة","Edit":"تعديل","Yes":"نعم","No":"لا","Done":"تم","Retry":"إعادة المحاولة","Error":"خطأ","Success":"نجاح","Warning":"تحذير","Required":"مطلوب","Optional":"اختياري","Select an option":"اختر خيارًا","Choose file":"اختر ملفًا","No results found":"لم يتم العثور على نتائج","Please wait":"يرجى الانتظار","Something went wrong":"حدث خطأ ما","Network error":"خطأ في الشبكة","Try again later":"حاول مرة أخرى لاحقًا","First name":"الاسم الأول","Last name":"اسم العائلة","Email":"البريد الإلكتروني","Message":"الرسالة","Description":"الوصف","Amount":"المبلغ","Date":"التاريخ","Status":"الحالة","Pending":"قيد الانتظار","Successful":"ناجح","Failed":"فشل","Processing":"قيد المعالجة","Available":"متاح","Unavailable":"غير متاح","Mark as read":"وضع علامة كمقروء","View all":"عرض الكل","Language":"اللغة"}
  };
  for (const [language, terms] of Object.entries(sharedTerms)) Object.assign(translations[language], terms);

  // Cross-module workflow copy: Store catalogue, checkout, wallet UI, account,
  // notifications and digital-service forms. Financial values and transaction data
  // remain dynamic and are deliberately not translated.
  const workflowTerms = {
    fr: {
      "Close share options":"Fermer les options de partage","Product link copied. Paste it into TikTok, Instagram or any social post.":"Lien du produit copié. Collez-le dans TikTok, Instagram ou une publication.","Close enquiry form":"Fermer le formulaire de demande","Close media viewer":"Fermer la visionneuse","Previous product image":"Image précédente du produit","Next product image":"Image suivante du produit","Product images and videos":"Images et vidéos du produit","Share product":"Partager le produit","Catalogue temporarily unavailable.":"Catalogue temporairement indisponible.","Please contact our team for assistance.":"Veuillez contacter notre équipe pour obtenir de l’aide.","Submitting…":"Envoi en cours…","Submit enquiry":"Envoyer la demande","Close checkout":"Fermer le paiement","Cancel Wallet payment":"Annuler le paiement par portefeuille","Update your shipping address":"Mettre à jour votre adresse de livraison","Close address editor":"Fermer l’éditeur d’adresse","Loading your saved address…":"Chargement de votre adresse enregistrée…","Add a new address":"Ajouter une nouvelle adresse","Choose state":"Choisir un État","Choose LGA":"Choisir une zone administrative","Order number":"Numéro de commande","Quantity":"Quantité","Decrease quantity":"Diminuer la quantité","Increase quantity":"Augmenter la quantité","Confirm delivery total":"Confirmer le total de la livraison","Confirming delivery total…":"Confirmation du total de la livraison…","Opening secure Paystack checkout…":"Ouverture du paiement sécurisé Paystack…","Your saved address has been saved. It will be shown automatically at checkout.":"Votre adresse a été enregistrée et sera affichée automatiquement lors du paiement.","Notifications are temporarily unavailable. Please try again shortly.":"Les notifications sont temporairement indisponibles. Veuillez réessayer bientôt.","Allow notifications":"Autoriser les notifications","Not now":"Pas maintenant","Order progress":"Suivi de la commande","No orders yet":"Aucune commande pour le moment","Explore Unique Store":"Découvrir la boutique","Add money to wallet":"Ajouter de l’argent au portefeuille","Choose an amount, continue to secure Paystack Checkout, then return here for automatic payment verification.":"Choisissez un montant, poursuivez vers le paiement sécurisé Paystack, puis revenez ici pour la vérification automatique.","Verify a Payment":"Vérifier un paiement","Amount (NGN)":"Montant (NGN)","Continue to Paystack":"Continuer vers Paystack","Verify Payment":"Vérifier le paiement","Preparing secure checkout…":"Préparation du paiement sécurisé…","Checking current provider pricing…":"Vérification des tarifs actuels du fournisseur…","Regular data":"Forfait Internet standard","Refresh all networks":"Actualiser tous les réseaux","Save changes":"Enregistrer les modifications","You're all caught up. New company updates will appear here.":"Vous êtes à jour. Les nouvelles informations de l’entreprise apparaîtront ici."
    },
    ha: {
      "Close share options":"Rufe zaɓuɓɓukan rabawa","Product link copied. Paste it into TikTok, Instagram or any social post.":"An kwafi hanyar haɗin samfurin. Liƙa ta a TikTok, Instagram ko wani rubutu.","Close enquiry form":"Rufe fom ɗin tambaya","Close media viewer":"Rufe mai duba hotuna","Previous product image":"Hoton samfurin da ya gabata","Next product image":"Hoton samfurin na gaba","Product images and videos":"Hotuna da bidiyon samfur","Share product":"Raba samfur","Catalogue temporarily unavailable.":"Ba a samun kundin kayayyaki na ɗan lokaci.","Please contact our team for assistance.":"Da fatan za a tuntuɓi ƙungiyarmu don taimako.","Submitting…":"Ana aikawa…","Submit enquiry":"Aika tambaya","Close checkout":"Rufe biyan kuɗi","Cancel Wallet payment":"Soke biyan kuɗin walat","Update your shipping address":"Sabunta adireshin isarwa","Close address editor":"Rufe editan adireshi","Loading your saved address…":"Ana loda adireshin da aka ajiye…","Add a new address":"Ƙara sabon adireshi","Choose state":"Zaɓi jiha","Choose LGA":"Zaɓi ƙaramar hukuma","Order number":"Lambar oda","Quantity":"Adadi","Decrease quantity":"Rage adadi","Increase quantity":"Ƙara adadi","Confirm delivery total":"Tabbatar da jimillar kuɗin isarwa","Confirming delivery total…":"Ana tabbatar da jimillar kuɗin isarwa…","Opening secure Paystack checkout…":"Ana buɗe amintaccen shafin biyan Paystack…","Your saved address has been saved. It will be shown automatically at checkout.":"An adana adireshinka. Za a nuna shi kai tsaye lokacin biya.","Notifications are temporarily unavailable. Please try again shortly.":"Ba a samun sanarwa na ɗan lokaci. Da fatan za a sake gwadawa nan ba da jimawa ba.","Allow notifications":"Ba da izinin sanarwa","Not now":"Ba yanzu ba","Order progress":"Ci gaban oda","No orders yet":"Babu oda tukuna","Explore Unique Store":"Duba Shagon Unique","Add money to wallet":"Ƙara kuɗi a walat","Choose an amount, continue to secure Paystack Checkout, then return here for automatic payment verification.":"Zaɓi adadi, ci gaba zuwa amintaccen biyan Paystack, sannan ka dawo nan domin tabbatar da biyan kuɗi ta atomatik.","Verify a Payment":"Tabbatar da biyan kuɗi","Amount (NGN)":"Adadi (NGN)","Continue to Paystack":"Ci gaba zuwa Paystack","Verify Payment":"Tabbatar da biya","Preparing secure checkout…":"Ana shirya amintaccen shafin biya…","Checking current provider pricing…":"Ana duba farashin mai samar da sabis na yanzu…","Regular data":"Data ta yau da kullum","Refresh all networks":"Sabunta duk hanyoyin sadarwa","Save changes":"Ajiye canje-canje","You're all caught up. New company updates will appear here.":"Ka gama duba komai. Sabbin sanarwar kamfani za su bayyana a nan."
    },
    yo: {
      "Close share options":"Pa àwọn àṣàyàn pínpín","Product link copied. Paste it into TikTok, Instagram or any social post.":"A ti daakọ ìjápọ̀ ọjà náà. Lẹ̀ mọ́ ọn sí TikTok, Instagram tàbí ìfìwéránṣẹ́.","Close enquiry form":"Pa fọ́ọ̀mù ìbéèrè","Close media viewer":"Pa olùwò àwòrán","Previous product image":"Àwòrán ọjà tó ṣáájú","Next product image":"Àwòrán ọjà tó kàn","Product images and videos":"Àwọn àwòrán àti fídíò ọjà","Share product":"Pín ọjà","Catalogue temporarily unavailable.":"Kátálọ́ọ̀gù kò sí fún ìgbà díẹ̀.","Please contact our team for assistance.":"Jọ̀wọ́ kàn sí ẹgbẹ́ wa fún ìrànlọ́wọ́.","Submitting…":"Ń fi ránṣẹ́…","Submit enquiry":"Fi ìbéèrè ránṣẹ́","Close checkout":"Pa ìsanwó","Cancel Wallet payment":"Fagilé ìsanwó Woletì","Update your shipping address":"Ṣàtúnṣe àdírẹ́sì ìfijiṣẹ́","Close address editor":"Pa àtúnṣe àdírẹ́sì","Loading your saved address…":"Ń gbé àdírẹ́sì tí o fi pamọ́ wá…","Add a new address":"Fi àdírẹ́sì tuntun kún un","Choose state":"Yan ìpínlẹ̀","Choose LGA":"Yan ìjọba ìbílẹ̀","Order number":"Nọ́ńbà àṣẹ","Quantity":"Iye","Decrease quantity":"Dín iye kù","Increase quantity":"Fi iye kún un","Confirm delivery total":"Jẹ́rìísí àpapọ̀ owó ìfijiṣẹ́","Confirming delivery total…":"Ń jẹ́rìísí àpapọ̀ owó ìfijiṣẹ́…","Opening secure Paystack checkout…":"Ń ṣí ojú ìsanwó Paystack tó ní ààbò…","Your saved address has been saved. It will be shown automatically at checkout.":"A ti fi àdírẹ́sì rẹ pamọ́. Yóò hàn fúnra rẹ nígbà ìsanwó.","Notifications are temporarily unavailable. Please try again shortly.":"Àwọn ìfitónilétí kò sí fún ìgbà díẹ̀. Jọ̀wọ́ tún gbìyànjú láìpẹ́.","Allow notifications":"Gba àwọn ìfitónilétí láàyè","Not now":"Kì í ṣe báyìí","Order progress":"Ìlọsíwájú àṣẹ","No orders yet":"Kò sí àṣẹ kankan síbẹ̀","Explore Unique Store":"Ṣàwárí Ilé Ìtajà Unique","Add money to wallet":"Fi owó kún Woletì","Choose an amount, continue to secure Paystack Checkout, then return here for automatic payment verification.":"Yan iye owó, tẹ̀síwájú sí ìsanwó Paystack tó ní ààbò, lẹ́yìn náà padà síbí fún ìjẹ́rìísí ìsanwó aládàáṣiṣẹ́.","Verify a Payment":"Jẹ́rìísí ìsanwó","Amount (NGN)":"Iye (NGN)","Continue to Paystack":"Tẹ̀síwájú sí Paystack","Verify Payment":"Jẹ́rìísí ìsanwó","Preparing secure checkout…":"Ń pèsè ojú ìsanwó tó ní ààbò…","Checking current provider pricing…":"Ń ṣàyẹ̀wò iye owó olùpèsè lọ́wọ́lọ́wọ́…","Regular data":"Dáta déédéé","Refresh all networks":"Tún gbogbo nẹ́tíwọ́ọ̀kù ṣe","Save changes":"Fi àwọn àyípadà pamọ́","You're all caught up. New company updates will appear here.":"O ti ka gbogbo rẹ tán. Àwọn ìròyìn tuntun ilé-iṣẹ́ yóò hàn níbí."
    },
    ig: {
      "Close share options":"Mechie nhọrọ nkekọrịta","Product link copied. Paste it into TikTok, Instagram or any social post.":"E depụtaghachila njikọ ngwaahịa a. Tapawa ya na TikTok, Instagram ma ọ bụ ozi mgbasa.","Close enquiry form":"Mechie fọm ajụjụ","Close media viewer":"Mechie ihe ngosi foto","Previous product image":"Foto ngwaahịa gara aga","Next product image":"Foto ngwaahịa na-esote","Product images and videos":"Foto na vidiyo ngwaahịa","Share product":"Kekọrịta ngwaahịa","Catalogue temporarily unavailable.":"Ndepụta ngwaahịa adịghị nwa oge.","Please contact our team for assistance.":"Biko kpọtụrụ ndị otu anyị maka enyemaka.","Submitting…":"A na-eziga…","Submit enquiry":"Zipu ajụjụ","Close checkout":"Mechie ịkwụ ụgwọ","Cancel Wallet payment":"Kagbuo ịkwụ ụgwọ obere akpa","Update your shipping address":"Melite adreesị nnyefe gị","Close address editor":"Mechie ndezi adreesị","Loading your saved address…":"A na-ebudata adreesị ị chekwara…","Add a new address":"Tinye adreesị ọhụrụ","Choose state":"Họrọ steeti","Choose LGA":"Họrọ ọchịchị ime obodo","Order number":"Nọmba iwu","Quantity":"Ọnụọgụ","Decrease quantity":"Belata ọnụọgụ","Increase quantity":"Mụbaa ọnụọgụ","Confirm delivery total":"Kwenye mkpokọta ụgwọ nnyefe","Confirming delivery total…":"A na-akwado mkpokọta ụgwọ nnyefe…","Opening secure Paystack checkout…":"A na-emepe ebe ịkwụ ụgwọ Paystack echekwara…","Your saved address has been saved. It will be shown automatically at checkout.":"E chekwara adreesị gị. Ọ ga-apụta n'onwe ya mgbe ị na-akwụ ụgwọ.","Notifications are temporarily unavailable. Please try again shortly.":"Ọkwa ozi adịghị nwa oge. Biko nwaa ọzọ obere oge.","Allow notifications":"Kwe ka ozi ngosi bata","Not now":"Ọ bụghị ugbu a","Order progress":"Ọganihu iwu","No orders yet":"Enweghị iwu ọ bụla ugbu a","Explore Unique Store":"Lelee Ụlọ Ahịa Unique","Add money to wallet":"Tinye ego na obere akpa","Choose an amount, continue to secure Paystack Checkout, then return here for automatic payment verification.":"Họrọ ego, gaa n'ihu na ịkwụ ụgwọ Paystack echekwara, wee laghachi ebe a ka a nyochaa ịkwụ ụgwọ ahụ na-akpaghị aka.","Verify a Payment":"Nyochaa ịkwụ ụgwọ","Amount (NGN)":"Ego (NGN)","Continue to Paystack":"Gaa n'ihu na Paystack","Verify Payment":"Nyochaa ịkwụ ụgwọ","Preparing secure checkout…":"A na-akwadebe ebe ịkwụ ụgwọ echekwara…","Checking current provider pricing…":"A na-enyocha ọnụ ahịa onye na-eweta ọrụ ugbu a…","Regular data":"Data nkịtị","Refresh all networks":"Melite netwọkụ niile","Save changes":"Chekwaa mgbanwe","You're all caught up. New company updates will appear here.":"Ị gụchaala ozi niile. Ozi ọhụrụ ụlọ ọrụ ga-apụta ebe a."
    },
    ar: {
      "Close share options":"إغلاق خيارات المشاركة","Product link copied. Paste it into TikTok, Instagram or any social post.":"تم نسخ رابط المنتج. الصقه في تيك توك أو إنستغرام أو أي منشور.","Close enquiry form":"إغلاق نموذج الاستفسار","Close media viewer":"إغلاق عارض الوسائط","Previous product image":"صورة المنتج السابقة","Next product image":"صورة المنتج التالية","Product images and videos":"صور ومقاطع فيديو المنتج","Share product":"مشاركة المنتج","Catalogue temporarily unavailable.":"الكتالوج غير متاح مؤقتًا.","Please contact our team for assistance.":"يرجى التواصل مع فريقنا للحصول على المساعدة.","Submitting…":"جارٍ الإرسال…","Submit enquiry":"إرسال الاستفسار","Close checkout":"إغلاق إتمام الشراء","Cancel Wallet payment":"إلغاء الدفع من المحفظة","Update your shipping address":"تحديث عنوان التوصيل","Close address editor":"إغلاق محرر العنوان","Loading your saved address…":"جارٍ تحميل عنوانك المحفوظ…","Add a new address":"إضافة عنوان جديد","Choose state":"اختر الولاية","Choose LGA":"اختر منطقة الحكومة المحلية","Order number":"رقم الطلب","Quantity":"الكمية","Decrease quantity":"تقليل الكمية","Increase quantity":"زيادة الكمية","Confirm delivery total":"تأكيد إجمالي التوصيل","Confirming delivery total…":"جارٍ تأكيد إجمالي التوصيل…","Opening secure Paystack checkout…":"جارٍ فتح صفحة دفع Paystack الآمنة…","Your saved address has been saved. It will be shown automatically at checkout.":"تم حفظ عنوانك وسيظهر تلقائيًا عند إتمام الشراء.","Notifications are temporarily unavailable. Please try again shortly.":"الإشعارات غير متاحة مؤقتًا. يرجى المحاولة مرة أخرى قريبًا.","Allow notifications":"السماح بالإشعارات","Not now":"ليس الآن","Order progress":"حالة تقدم الطلب","No orders yet":"لا توجد طلبات حتى الآن","Explore Unique Store":"استكشف متجر Unique","Add money to wallet":"إضافة أموال إلى المحفظة","Choose an amount, continue to secure Paystack Checkout, then return here for automatic payment verification.":"اختر مبلغًا، ثم تابع إلى صفحة دفع Paystack الآمنة، وبعدها ارجع إلى هنا للتحقق التلقائي من الدفع.","Verify a Payment":"التحقق من الدفع","Amount (NGN)":"المبلغ (NGN)","Continue to Paystack":"المتابعة إلى Paystack","Verify Payment":"التحقق من الدفع","Preparing secure checkout…":"جارٍ تجهيز صفحة الدفع الآمنة…","Checking current provider pricing…":"جارٍ التحقق من أسعار مزود الخدمة الحالية…","Regular data":"باقات البيانات العادية","Refresh all networks":"تحديث جميع الشبكات","Save changes":"حفظ التغييرات","You're all caught up. New company updates will appear here.":"لقد اطلعت على كل شيء. ستظهر تحديثات الشركة الجديدة هنا."
    }
  };
  for (const [language, terms] of Object.entries(workflowTerms)) Object.assign(translations[language], terms);

  const checkoutStatusTerms = {
    fr: {
      "Your saved addresses are ready. Select another address or add a new one.":"Vos adresses enregistrées sont prêtes. Sélectionnez une autre adresse ou ajoutez-en une nouvelle.",
      "Your saved address is ready. Your guest delivery details are loaded; make changes and save.":"Votre adresse enregistrée est prête. Les informations de livraison invité sont chargées ; modifiez-les et enregistrez.",
      "Address deleted.":"Adresse supprimée.",
      "Saving your address securely…":"Enregistrement sécurisé de votre adresse…",
      "Your address has changed. This delivery quote belongs to your previous address and cannot be used. Close this checkout and start a fresh checkout to calculate a new delivery total. No payment has been started.":"Votre adresse a changé. Ce devis de livraison correspond à l’ancienne adresse et ne peut pas être utilisé. Fermez ce paiement et recommencez pour calculer un nouveau total. Aucun paiement n’a été lancé.",
      "Your shipping address has been saved. It will be shown automatically at checkout.":"Votre adresse de livraison a été enregistrée. Elle s’affichera automatiquement au paiement.",
      "Verifying your Paystack payment and stock settlement. Please do not pay again.":"Vérification de votre paiement Paystack et du traitement du stock. Veuillez ne pas payer à nouveau.",
      "Paystack reports that this payment did not complete. No successful payment is recorded. Contact ARFTECH if your bank account was debited.":"Paystack indique que ce paiement n’a pas abouti. Aucun paiement réussi n’est enregistré. Contactez ARFTECH si votre compte bancaire a été débité.",
      "Payment is still being verified or stock settlement is processing. Do not pay again. You can check this same order again shortly.":"Le paiement est toujours en cours de vérification ou le traitement du stock est en cours. Ne payez pas à nouveau. Vous pourrez vérifier cette même commande bientôt.",
      "Your ARFTECH receipt download has started.":"Le téléchargement de votre reçu ARFTECH a commencé.",
      "Checkout is paused. Update your shipping address from the catalogue, then select Checkout again.":"Le paiement est en pause. Mettez à jour votre adresse de livraison depuis le catalogue, puis sélectionnez à nouveau Payer.",
      "Order preparation failed. Retry Checkout; no payment was started.":"La préparation de la commande a échoué. Réessayez le paiement ; aucun paiement n’a été lancé.",
      "This delivery quote has expired. Restart checkout to request a fresh delivery quote. No payment has been initiated.":"Ce devis de livraison a expiré. Recommencez le paiement pour obtenir un nouveau devis. Aucun paiement n’a été lancé.",
      "Your delivery total has been accepted. Choose how you want to pay.":"Le total de livraison a été accepté. Choisissez votre mode de paiement.",
      "Your final order total is confirmed. Choose one payment method below.":"Le total final de la commande est confirmé. Choisissez un mode de paiement ci-dessous.",
      "Wallet payment cancelled. No money was deducted.":"Paiement par portefeuille annulé. Aucun montant n’a été débité.",
      "Wallet payment confirmed.":"Paiement par portefeuille confirmé.",
      "Your prepared order is restored. Connecting your ARFTECH Digital Wallet…":"Votre commande préparée a été restaurée. Connexion à votre portefeuille numérique ARFTECH…"
    },
    ha: {
      "Your saved addresses are ready. Select another address or add a new one.":"Adireshin da ka adana sun shirya. Zaɓi wani adireshi ko ƙara sabo.",
      "Your saved address is ready. Your guest delivery details are loaded; make changes and save.":"Adireshin da ka adana ya shirya. An loda bayanan isarwa na baƙo; yi gyara sannan ka ajiye.",
      "Address deleted.":"An goge adireshi.",
      "Saving your address securely…":"Ana adana adireshinka cikin tsaro…",
      "Your address has changed. This delivery quote belongs to your previous address and cannot be used. Close this checkout and start a fresh checkout to calculate a new delivery total. No payment has been started.":"Adireshinka ya canza. Wannan ƙididdigar kuɗin isarwa ta tsohon adireshi ce kuma ba za a iya amfani da ita ba. Rufe wannan shafin biya ka fara sabo domin a ƙididdige sabon kuɗin isarwa. Ba a fara biya ba.",
      "Your shipping address has been saved. It will be shown automatically at checkout.":"An adana adireshin isarwarka. Za a nuna shi kai tsaye lokacin biya.",
      "Verifying your Paystack payment and stock settlement. Please do not pay again.":"Ana tabbatar da biyan Paystack da shirya kaya. Kada ka sake biya.",
      "Paystack reports that this payment did not complete. No successful payment is recorded. Contact ARFTECH if your bank account was debited.":"Paystack ya nuna cewa biyan bai kammala ba. Ba a rubuta nasarar biya ba. Tuntuɓi ARFTECH idan an cire kuɗi daga asusun bankinka.",
      "Payment is still being verified or stock settlement is processing. Do not pay again. You can check this same order again shortly.":"Ana ci gaba da tabbatar da biya ko shirya kaya. Kada ka sake biya. Za ka iya sake duba wannan odar nan ba da jimawa ba.",
      "Your ARFTECH receipt download has started.":"An fara sauke rasit ɗin ARFTECH.",
      "Checkout is paused. Update your shipping address from the catalogue, then select Checkout again.":"An dakatar da biya. Sabunta adireshin isarwa daga kundin kaya, sannan ka sake zaɓar biya.",
      "Order preparation failed. Retry Checkout; no payment was started.":"Shirya oda ya kasa. Sake gwada biya; ba a fara biyan kuɗi ba.",
      "This delivery quote has expired. Restart checkout to request a fresh delivery quote. No payment has been initiated.":"Wannan ƙididdigar kuɗin isarwa ta ƙare. Sake fara biya domin neman sabuwar ƙididdiga. Ba a fara biya ba.",
      "Your delivery total has been accepted. Choose how you want to pay.":"An amince da jimillar kuɗin isarwa. Zaɓi yadda kake son biya.",
      "Your final order total is confirmed. Choose one payment method below.":"An tabbatar da jimillar kuɗin odarka. Zaɓi hanyar biya ɗaya a ƙasa.",
      "Wallet payment cancelled. No money was deducted.":"An soke biyan walat. Ba a cire kuɗi ba.",
      "Wallet payment confirmed.":"An tabbatar da biyan walat.",
      "Your prepared order is restored. Connecting your ARFTECH Digital Wallet…":"An dawo da odar da aka shirya. Ana haɗawa da walat ɗin ARFTECH…"
    },
    yo: {
      "Your saved addresses are ready. Select another address or add a new one.":"Àwọn àdírẹ́sì tí o fi pamọ́ ti ṣetán. Yan àdírẹ́sì mìíràn tàbí fi tuntun kún un.",
      "Your saved address is ready. Your guest delivery details are loaded; make changes and save.":"Àdírẹ́sì tí o fi pamọ́ ti ṣetán. A ti gbé àlàyé ìfijiṣẹ́ àlejò wá; ṣe àtúnṣe kí o sì fi pamọ́.",
      "Address deleted.":"A ti pa àdírẹ́sì rẹ́.",
      "Saving your address securely…":"Ń fi àdírẹ́sì rẹ pamọ́ ní ààbò…",
      "Your address has changed. This delivery quote belongs to your previous address and cannot be used. Close this checkout and start a fresh checkout to calculate a new delivery total. No payment has been started.":"Àdírẹ́sì rẹ ti yí padà. Ìṣírò owó ìfijiṣẹ́ yìí jẹ́ ti àdírẹ́sì àtijọ́ rẹ, kò sì ṣeé lò. Pa ìsanwó yìí kí o sì bẹ̀rẹ̀ tuntun láti ṣírò owó ìfijiṣẹ́ tuntun. A kò tíì bẹ̀rẹ̀ ìsanwó.",
      "Your shipping address has been saved. It will be shown automatically at checkout.":"A ti fi àdírẹ́sì ìfijiṣẹ́ rẹ pamọ́. Yóò hàn fúnra rẹ nígbà ìsanwó.",
      "Verifying your Paystack payment and stock settlement. Please do not pay again.":"Ń jẹ́rìísí ìsanwó Paystack rẹ àti ìmúrasílẹ̀ ọjà. Jọ̀wọ́ má ṣe tún san owó.",
      "Paystack reports that this payment did not complete. No successful payment is recorded. Contact ARFTECH if your bank account was debited.":"Paystack sọ pé ìsanwó yìí kò parí. A kò gba ìsanwó àṣeyọrí sílẹ̀. Kàn sí ARFTECH bí wọ́n bá ti yọ owó kúrò ní àkáǹtì báǹkì rẹ.",
      "Payment is still being verified or stock settlement is processing. Do not pay again. You can check this same order again shortly.":"A ṣì ń jẹ́rìísí ìsanwó tàbí ń ṣe ìmúrasílẹ̀ ọjà. Má ṣe tún san owó. O lè tún ṣàyẹ̀wò àṣẹ yìí láìpẹ́.",
      "Your ARFTECH receipt download has started.":"Ìgbàsílẹ̀ risiti ARFTECH rẹ ti bẹ̀rẹ̀.",
      "Checkout is paused. Update your shipping address from the catalogue, then select Checkout again.":"Ìsanwó dúró fún ìgbà díẹ̀. Ṣàtúnṣe àdírẹ́sì ìfijiṣẹ́ rẹ láti inú kátálọ́ọ̀gù, lẹ́yìn náà yan ìsanwó lẹ́ẹ̀kansi.",
      "Order preparation failed. Retry Checkout; no payment was started.":"Ìmúrasílẹ̀ àṣẹ kò ṣiṣẹ́. Tun ìsanwó gbìyànjú; a kò tíì bẹ̀rẹ̀ ìsanwó.",
      "This delivery quote has expired. Restart checkout to request a fresh delivery quote. No payment has been initiated.":"Ìṣírò owó ìfijiṣẹ́ yìí ti parí. Bẹ̀rẹ̀ ìsanwó tuntun láti béèrè ìṣírò tuntun. A kò tíì bẹ̀rẹ̀ ìsanwó.",
      "Your delivery total has been accepted. Choose how you want to pay.":"A ti gba àpapọ̀ owó ìfijiṣẹ́. Yan bí o ṣe fẹ́ sanwó.",
      "Your final order total is confirmed. Choose one payment method below.":"A ti jẹ́rìísí àpapọ̀ owó àṣẹ rẹ. Yan ọ̀nà ìsanwó kan ní ìsàlẹ̀.",
      "Wallet payment cancelled. No money was deducted.":"A fagilé ìsanwó Woletì. A kò yọ owó kankan.",
      "Wallet payment confirmed.":"A ti jẹ́rìísí ìsanwó Woletì.",
      "Your prepared order is restored. Connecting your ARFTECH Digital Wallet…":"A ti mú àṣẹ tí a ti pèsè padà. Ń so mọ́ Woletì Díjítà ARFTECH…"
    },
    ig: {
      "Your saved addresses are ready. Select another address or add a new one.":"Adreesị ndị i chekwara adịla njikere. Họrọ adreesị ọzọ ma ọ bụ tinye nke ọhụrụ.",
      "Your saved address is ready. Your guest delivery details are loaded; make changes and save.":"Adreesị i chekwara adịla njikere. Ebugola nkọwa nnyefe onye ọbịa; mee mgbanwe ma chekwaa.",
      "Address deleted.":"Ehichapụrụ adreesị.",
      "Saving your address securely…":"A na-echekwa adreesị gị n'ụzọ nchekwa…",
      "Your address has changed. This delivery quote belongs to your previous address and cannot be used. Close this checkout and start a fresh checkout to calculate a new delivery total. No payment has been started.":"Adreesị gị agbanweela. Ọnụ ego nnyefe a bụ nke adreesị ochie gị, enweghịkwa ike iji ya. Mechie ịkwụ ụgwọ a ma malite nke ọhụrụ iji gbakọọ ọnụ ego nnyefe ọhụrụ. Amalitebeghị ịkwụ ụgwọ.",
      "Your shipping address has been saved. It will be shown automatically at checkout.":"Echekwara adreesị nnyefe gị. Ọ ga-apụta n'onwe ya mgbe ị na-akwụ ụgwọ.",
      "Verifying your Paystack payment and stock settlement. Please do not pay again.":"A na-enyocha ịkwụ ụgwọ Paystack gị na nhazi ngwaahịa. Biko akwụla ụgwọ ọzọ.",
      "Paystack reports that this payment did not complete. No successful payment is recorded. Contact ARFTECH if your bank account was debited.":"Paystack kwuru na ịkwụ ụgwọ a emechaghị. Edekọghị ịkwụ ụgwọ gara nke ọma. Kpọtụrụ ARFTECH ma ọ bụrụ na e wepụrụ ego na akaụntụ ụlọ akụ gị.",
      "Payment is still being verified or stock settlement is processing. Do not pay again. You can check this same order again shortly.":"A ka na-enyocha ịkwụ ụgwọ ma ọ bụ na-ahazi ngwaahịa. Akwụla ụgwọ ọzọ. Ị nwere ike ịlele otu iwu a ọzọ n'oge na-adịghị anya.",
      "Your ARFTECH receipt download has started.":"Nbudata nnata ARFTECH gị amalitela.",
      "Checkout is paused. Update your shipping address from the catalogue, then select Checkout again.":"Akwụsịla ịkwụ ụgwọ nwa oge. Melite adreesị nnyefe gị site na katalọgụ, wee họrọ ịkwụ ụgwọ ọzọ.",
      "Order preparation failed. Retry Checkout; no payment was started.":"Nkwadebe iwu dara. Nwaa ịkwụ ụgwọ ọzọ; amalitebeghị ịkwụ ụgwọ.",
      "This delivery quote has expired. Restart checkout to request a fresh delivery quote. No payment has been initiated.":"Oge ọnụego nnyefe a agwụla. Malite ịkwụ ụgwọ ọzọ iji rịọ ọnụego ọhụrụ. Amalitebeghị ịkwụ ụgwọ.",
      "Your delivery total has been accepted. Choose how you want to pay.":"Anabatala mkpokọta ụgwọ nnyefe. Họrọ otu ịchọrọ isi kwụọ ụgwọ.",
      "Your final order total is confirmed. Choose one payment method below.":"Ekwenyela mkpokọta ụgwọ iwu ikpeazụ gị. Họrọ otu ụzọ ịkwụ ụgwọ dị n'okpuru.",
      "Wallet payment cancelled. No money was deducted.":"Akagbuola ịkwụ ụgwọ obere akpa. Ewepụghị ego ọ bụla.",
      "Wallet payment confirmed.":"Ekwenyela ịkwụ ụgwọ obere akpa.",
      "Your prepared order is restored. Connecting your ARFTECH Digital Wallet…":"Eweghachila iwu gị a kwadebere. A na-ejikọ na obere akpa dijitalụ ARFTECH…"
    },
    ar: {
      "Your saved addresses are ready. Select another address or add a new one.":"عناوينك المحفوظة جاهزة. اختر عنوانًا آخر أو أضف عنوانًا جديدًا.",
      "Your saved address is ready. Your guest delivery details are loaded; make changes and save.":"عنوانك المحفوظ جاهز. تم تحميل تفاصيل توصيل الضيف؛ أجرِ التعديلات ثم احفظها.",
      "Address deleted.":"تم حذف العنوان.",
      "Saving your address securely…":"جارٍ حفظ عنوانك بأمان…",
      "Your address has changed. This delivery quote belongs to your previous address and cannot be used. Close this checkout and start a fresh checkout to calculate a new delivery total. No payment has been started.":"لقد تغير عنوانك. عرض سعر التوصيل هذا مرتبط بعنوانك السابق ولا يمكن استخدامه. أغلق عملية الدفع هذه وابدأ عملية جديدة لحساب إجمالي توصيل جديد. لم تبدأ أي عملية دفع.",
      "Your shipping address has been saved. It will be shown automatically at checkout.":"تم حفظ عنوان التوصيل وسيظهر تلقائيًا عند إتمام الشراء.",
      "Verifying your Paystack payment and stock settlement. Please do not pay again.":"جارٍ التحقق من دفعة Paystack وتسوية المخزون. يرجى عدم الدفع مرة أخرى.",
      "Paystack reports that this payment did not complete. No successful payment is recorded. Contact ARFTECH if your bank account was debited.":"تفيد Paystack بأن هذه الدفعة لم تكتمل. لم يتم تسجيل دفعة ناجحة. تواصل مع ARFTECH إذا تم خصم المبلغ من حسابك البنكي.",
      "Payment is still being verified or stock settlement is processing. Do not pay again. You can check this same order again shortly.":"لا يزال التحقق من الدفع جاريًا أو تتم معالجة المخزون. لا تدفع مرة أخرى. يمكنك التحقق من الطلب نفسه بعد قليل.",
      "Your ARFTECH receipt download has started.":"بدأ تنزيل إيصال ARFTECH الخاص بك.",
      "Checkout is paused. Update your shipping address from the catalogue, then select Checkout again.":"تم إيقاف إتمام الشراء مؤقتًا. حدّث عنوان التوصيل من الكتالوج، ثم اختر إتمام الشراء مجددًا.",
      "Order preparation failed. Retry Checkout; no payment was started.":"تعذر تجهيز الطلب. أعد محاولة إتمام الشراء؛ لم تبدأ أي عملية دفع.",
      "This delivery quote has expired. Restart checkout to request a fresh delivery quote. No payment has been initiated.":"انتهت صلاحية عرض سعر التوصيل. أعد بدء إتمام الشراء لطلب عرض جديد. لم يتم بدء أي دفع.",
      "Your delivery total has been accepted. Choose how you want to pay.":"تم قبول إجمالي التوصيل. اختر طريقة الدفع التي تفضلها.",
      "Your final order total is confirmed. Choose one payment method below.":"تم تأكيد الإجمالي النهائي للطلب. اختر طريقة دفع واحدة أدناه.",
      "Wallet payment cancelled. No money was deducted.":"تم إلغاء الدفع من المحفظة. لم يتم خصم أي مبلغ.",
      "Wallet payment confirmed.":"تم تأكيد الدفع من المحفظة.",
      "Your prepared order is restored. Connecting your ARFTECH Digital Wallet…":"تمت استعادة طلبك المُجهز. جارٍ الاتصال بمحفظة ARFTECH الرقمية…"
    }
  };
  for (const [language, terms] of Object.entries(checkoutStatusTerms)) Object.assign(translations[language], terms);



  // Additional live service-centre, identity-service, wallet and notification feedback.
  // These are interface strings only; provider responses, amounts and transaction data stay intact.
  const serviceFeedbackTerms = {
    fr: {
      "Checking current provider pricing…":"Vérification des tarifs actuels du fournisseur…",
      "Provider catalogue price (not final charge):":"Prix du catalogue fournisseur (pas le montant final) :",
      "Price or account eligibility not confirmed yet.":"Le prix ou l’éligibilité du compte n’est pas encore confirmé.",
      "Live pricing unavailable. No request or charge was made.":"Tarifs en direct indisponibles. Aucune demande ni aucun débit n’a été effectué.",
      "Live modification options not confirmed for this account.":"Les options de modification en direct ne sont pas confirmées pour ce compte.",
      "Live service pricing checked. No identity details were submitted and no wallet charge was made.":"Tarifs du service vérifiés. Aucune donnée d’identité n’a été envoyée et aucun débit du portefeuille n’a été effectué.",
      "Secure customer session is still loading. Please reopen this service.":"La session client sécurisée est en cours de chargement. Veuillez rouvrir ce service.",
      "Could not load provider pricing.":"Impossible de charger les tarifs du fournisseur.",
      "Preview confirmed — activation disabled":"Aperçu confirmé — activation désactivée",
      "Refresh all networks":"Actualiser tous les réseaux",
      "Allow notifications":"Autoriser les notifications",
      "Not now":"Pas maintenant",
      "Enabling…":"Activation…",
      "You're all caught up. New company updates will appear here.":"Vous êtes à jour. Les nouvelles actualités de l’entreprise apparaîtront ici.",
      "Contact Customer Support on WhatsApp":"Contacter le support client sur WhatsApp",
      "View details":"Voir les détails",
      "Mark as read":"Marquer comme lu",
      "Notifications are temporarily unavailable. Please try again.":"Les notifications sont temporairement indisponibles. Veuillez réessayer.",
      "Please sign in to view your notifications.":"Veuillez vous connecter pour consulter vos notifications.",
      "Device notifications are temporarily unavailable. Your account inbox is still enabled.":"Les notifications de l’appareil sont temporairement indisponibles. Votre boîte de réception reste active.",
      "Checking airtime price…":"Vérification du prix du crédit téléphonique…",
      "Review airtime purchase":"Vérifier l’achat de crédit téléphonique",
      "Processing airtime…":"Traitement du crédit téléphonique…",
      "Choose bundle":"Choisir un forfait",
      "No current data bundles available for network":"Aucun forfait de données disponible actuellement pour ce réseau",
      "Review data purchase":"Vérifier l’achat de données",
      "Processing data…":"Traitement des données…",
      "Select a plan":"Sélectionner un forfait",
      "Retrieving current data bundles…":"Récupération des forfaits de données actuels…",
      "Loading…":"Chargement…",
      "Load more orders":"Charger plus de commandes",
      "Dedicated bank account":"Compte bancaire dédié",
      "Wallet service connected":"Service de portefeuille connecté",
      "Wallet balance connected":"Solde du portefeuille connecté",
      "Wallet data could not be loaded":"Les données du portefeuille n’ont pas pu être chargées",
      "Secure wallet service temporarily unavailable":"Le service sécurisé du portefeuille est temporairement indisponible",
      "No wallet transactions yet":"Aucune transaction de portefeuille pour le moment",
      "Transaction history temporarily unavailable":"L’historique des transactions est temporairement indisponible"
    },
    ha: {
      "Checking current provider pricing…":"Ana duba farashin mai samarwa na yanzu…",
      "Provider catalogue price (not final charge):":"Farashin jerin mai samarwa (ba kuɗin ƙarshe ba):",
      "Price or account eligibility not confirmed yet.":"Ba a tabbatar da farashi ko cancantar asusun ba tukuna.",
      "Live pricing unavailable. No request or charge was made.":"Ba a samu farashin kai tsaye ba. Ba a aika buƙata ko cire kuɗi ba.",
      "Live modification options not confirmed for this account.":"Ba a tabbatar da zaɓuɓɓukan gyara na wannan asusu ba.",
      "Live service pricing checked. No identity details were submitted and no wallet charge was made.":"An duba farashin sabis. Ba a aika bayanan shaida ko cire kuɗi daga walat ba.",
      "Secure customer session is still loading. Please reopen this service.":"Ana buɗe zaman abokin ciniki mai tsaro. Da fatan za a sake buɗe wannan sabis.",
      "Could not load provider pricing.":"An kasa ɗauko farashin mai samarwa.",
      "Preview confirmed — activation disabled":"An tabbatar da samfoti — an kashe kunnawa",
      "Refresh all networks":"Sabunta dukkan hanyoyin sadarwa",
      "Allow notifications":"Ba da izinin sanarwa",
      "Not now":"Ba yanzu ba",
      "Enabling…":"Ana kunnawa…",
      "You're all caught up. New company updates will appear here.":"Ka karanta komai. Sabbin sanarwar kamfani za su bayyana a nan.",
      "Contact Customer Support on WhatsApp":"Tuntuɓi tallafin abokan ciniki ta WhatsApp",
      "View details":"Duba cikakkun bayanai",
      "Mark as read":"Alama a matsayin an karanta",
      "Notifications are temporarily unavailable. Please try again.":"Sanarwa ba su samuwa na ɗan lokaci. Da fatan za a sake gwadawa.",
      "Please sign in to view your notifications.":"Da fatan za a shiga domin ganin sanarwarka.",
      "Device notifications are temporarily unavailable. Your account inbox is still enabled.":"Sanarwar na'ura ba ta samuwa na ɗan lokaci. Akwatin sanarwar asusunka yana aiki.",
      "Checking airtime price…":"Ana duba farashin kati…",
      "Review airtime purchase":"Duba sayen katin waya",
      "Processing airtime…":"Ana sarrafa katin waya…",
      "Choose bundle":"Zaɓi kunshi",
      "No current data bundles available for network":"Babu kunshin data na yanzu a wannan hanyar sadarwa",
      "Review data purchase":"Duba sayen data",
      "Processing data…":"Ana sarrafa data…",
      "Select a plan":"Zaɓi tsari",
      "Retrieving current data bundles…":"Ana ɗauko kunshin data na yanzu…",
      "Loading…":"Ana lodawa…",
      "Load more orders":"Ɗauko ƙarin oda",
      "Dedicated bank account":"Asusun banki na musamman",
      "Wallet service connected":"An haɗa sabis ɗin walat",
      "Wallet balance connected":"An haɗa ma'aunin walat",
      "Wallet data could not be loaded":"An kasa ɗauko bayanan walat",
      "Secure wallet service temporarily unavailable":"Sabis ɗin walat mai tsaro ba ya samuwa na ɗan lokaci",
      "No wallet transactions yet":"Babu cinikin walat tukuna",
      "Transaction history temporarily unavailable":"Tarihin ciniki ba ya samuwa na ɗan lokaci"
    },
    yo: {
      "Checking current provider pricing…":"A ń ṣàyẹ̀wò iye owó olùpèsè lọ́wọ́lọ́wọ́…",
      "Provider catalogue price (not final charge):":"Iye owó àkójọ olùpèsè (kì í ṣe iye tí a ó gba níkẹyìn):",
      "Price or account eligibility not confirmed yet.":"A kò tíì fìdí iye owó tàbí ẹ̀tọ́ àkọọ́lẹ̀ múlẹ̀.",
      "Live pricing unavailable. No request or charge was made.":"Iye owó lọ́wọ́lọ́wọ́ kò sí. A kò fi ìbéèrè ránṣẹ́ tàbí gba owó kankan.",
      "Live modification options not confirmed for this account.":"A kò tíì jẹ́rìí àwọn àṣàyàn àtúnṣe fún àkọọ́lẹ̀ yìí.",
      "Live service pricing checked. No identity details were submitted and no wallet charge was made.":"A ti ṣàyẹ̀wò iye owó iṣẹ́. A kò fi ìsọfúnni ìdánimọ̀ ránṣẹ́, a kò sì yọ owó kúrò nínú àpamọ́.",
      "Secure customer session is still loading. Please reopen this service.":"Ìgbà ìbánisọ̀rọ̀ oníbàárà tó ní ààbò ṣì ń ṣí. Jọ̀wọ́ tún iṣẹ́ yìí ṣí.",
      "Could not load provider pricing.":"A kò lè gba iye owó olùpèsè.",
      "Preview confirmed — activation disabled":"A ti fìdí àwòrán àkọ́kọ́ múlẹ̀ — pípa iṣẹ́ sílẹ̀ kò ṣiṣẹ́",
      "Refresh all networks":"Tún gbogbo àwọn nẹ́tíwọ́ọ̀kì ṣe",
      "Allow notifications":"Gba àwọn ìfitónilétí láàyè",
      "Not now":"Kì í ṣe báyìí",
      "Enabling…":"Ń mú ṣiṣẹ́…",
      "You're all caught up. New company updates will appear here.":"O ti ka gbogbo rẹ̀. Àwọn ìròyìn tuntun ilé-iṣẹ́ yóò hàn níbí.",
      "Contact Customer Support on WhatsApp":"Kàn sí Ẹgbẹ́ Ìrànlọ́wọ́ Oníbàárà lórí WhatsApp",
      "View details":"Wo àlàyé",
      "Mark as read":"Sàmì sí i pé a ti kà á",
      "Notifications are temporarily unavailable. Please try again.":"Àwọn ìfitónilétí kò sí fún ìgbà díẹ̀. Jọ̀wọ́ tún gbìyànjú.",
      "Please sign in to view your notifications.":"Jọ̀wọ́ wọlé láti wo àwọn ìfitónilétí rẹ.",
      "Device notifications are temporarily unavailable. Your account inbox is still enabled.":"Àwọn ìfitónilétí ẹ̀rọ kò sí fún ìgbà díẹ̀. Àpótí ìfitónilétí àkọọ́lẹ̀ rẹ ṣì ń ṣiṣẹ́.",
      "Checking airtime price…":"A ń ṣàyẹ̀wò iye owó káàdì fóònù…",
      "Review airtime purchase":"Ṣàyẹ̀wò rírà káàdì fóònù",
      "Processing airtime…":"A ń ṣe ìṣiṣẹ́ káàdì fóònù…",
      "Choose bundle":"Yan ìdìpọ̀",
      "No current data bundles available for network":"Kò sí ìdìpọ̀ dátà tó wà fún nẹ́tíwọ́ọ̀kì yìí lọ́wọ́lọ́wọ́",
      "Review data purchase":"Ṣàyẹ̀wò rírà dátà",
      "Processing data…":"A ń ṣe ìṣiṣẹ́ dátà…",
      "Select a plan":"Yan ètò kan",
      "Retrieving current data bundles…":"A ń gba àwọn ìdìpọ̀ dátà lọ́wọ́lọ́wọ́…",
      "Loading…":"Ń ṣí…",
      "Load more orders":"Gba àwọn àṣẹ míì sí i",
      "Dedicated bank account":"Àkọọ́lẹ̀ báńkì pàtó",
      "Wallet service connected":"Iṣẹ́ àpamọ́ owó ti sopọ̀",
      "Wallet balance connected":"Ìwọ̀ntúnwọ̀nsì àpamọ́ owó ti sopọ̀",
      "Wallet data could not be loaded":"A kò lè gba dátà àpamọ́ owó",
      "Secure wallet service temporarily unavailable":"Iṣẹ́ àpamọ́ owó tó ní ààbò kò sí fún ìgbà díẹ̀",
      "No wallet transactions yet":"Kò tíì sí ìṣòwò àpamọ́ owó",
      "Transaction history temporarily unavailable":"Ìtàn ìṣòwò kò sí fún ìgbà díẹ̀"
    },
    ig: {
      "Checking current provider pricing…":"A na-enyocha ọnụahịa onye na-eweta ọrụ ugbu a…",
      "Provider catalogue price (not final charge):":"Ọnụahịa dị na ndepụta onye na-eweta ọrụ (ọ bụghị ụgwọ ikpeazụ):",
      "Price or account eligibility not confirmed yet.":"Ekwenyebeghị ọnụahịa ma ọ bụ ntozu akaụntụ.",
      "Live pricing unavailable. No request or charge was made.":"Ọnụahịa dị ugbu a adịghị. Ezigaghị arịrịọ ma ọ bụ wepụ ego.",
      "Live modification options not confirmed for this account.":"Ekwenyebeghị nhọrọ mgbanwe maka akaụntụ a.",
      "Live service pricing checked. No identity details were submitted and no wallet charge was made.":"Enyochala ọnụahịa ọrụ. Ezigaghị ozi njirimara, ewepụghịkwa ego na obere akpa.",
      "Secure customer session is still loading. Please reopen this service.":"Oge nnọkọ onye ahịa echekwara ka na-ebu. Biko mepee ọrụ a ọzọ.",
      "Could not load provider pricing.":"Enweghị ike ibudata ọnụahịa onye na-eweta ọrụ.",
      "Preview confirmed — activation disabled":"Ekwenyela nlele — agbanyụghị ọrụ ahụ",
      "Refresh all networks":"Melite netwọkụ niile",
      "Allow notifications":"Kwe ka ọkwa bata",
      "Not now":"Ọ bụghị ugbu a",
      "Enabling…":"A na-eme ka ọ rụọ ọrụ…",
      "You're all caught up. New company updates will appear here.":"Ị gụchaala ihe niile. Ozi ọhụrụ ụlọ ọrụ ga-apụta ebe a.",
      "Contact Customer Support on WhatsApp":"Kpọtụrụ Nkwado Ndị Ahịa na WhatsApp",
      "View details":"Lee nkọwa",
      "Mark as read":"Kaa akara na agụọla ya",
      "Notifications are temporarily unavailable. Please try again.":"Ọkwa adịghị nwa oge. Biko nwaa ọzọ.",
      "Please sign in to view your notifications.":"Biko banye ka ị hụ ọkwa gị.",
      "Device notifications are temporarily unavailable. Your account inbox is still enabled.":"Ọkwa ngwaọrụ adịghị nwa oge. Igbe ozi akaụntụ gị ka na-arụ ọrụ.",
      "Checking airtime price…":"A na-enyocha ọnụahịa kaadị ekwentị…",
      "Review airtime purchase":"Nyochaa ịzụta kaadị ekwentị",
      "Processing airtime…":"A na-ahazi kaadị ekwentị…",
      "Choose bundle":"Họrọ ngwugwu",
      "No current data bundles available for network":"Enweghị ngwugwu data dị ugbu a maka netwọkụ a",
      "Review data purchase":"Nyochaa ịzụta data",
      "Processing data…":"A na-ahazi data…",
      "Select a plan":"Họrọ atụmatụ",
      "Retrieving current data bundles…":"A na-enweta ngwugwu data dị ugbu a…",
      "Loading…":"A na-ebu…",
      "Load more orders":"Bubata iwu ndị ọzọ",
      "Dedicated bank account":"Akaụntụ ụlọ akụ pụrụ iche",
      "Wallet service connected":"Ejikọtala ọrụ obere akpa",
      "Wallet balance connected":"Ejikọtala nguzozi obere akpa",
      "Wallet data could not be loaded":"Enweghị ike ibudata data obere akpa",
      "Secure wallet service temporarily unavailable":"Ọrụ obere akpa echekwara adịghị nwa oge",
      "No wallet transactions yet":"Enweghị azụmahịa obere akpa ugbu a",
      "Transaction history temporarily unavailable":"Akụkọ azụmahịa adịghị nwa oge"
    },
    ar: {
      "Checking current provider pricing…":"جارٍ التحقق من أسعار مزوّد الخدمة الحالية…",
      "Provider catalogue price (not final charge):":"سعر قائمة مزوّد الخدمة (ليس المبلغ النهائي):",
      "Price or account eligibility not confirmed yet.":"لم يتم تأكيد السعر أو أهلية الحساب بعد.",
      "Live pricing unavailable. No request or charge was made.":"الأسعار المباشرة غير متاحة. لم يتم إرسال طلب أو خصم أي مبلغ.",
      "Live modification options not confirmed for this account.":"لم يتم تأكيد خيارات التعديل المباشرة لهذا الحساب.",
      "Live service pricing checked. No identity details were submitted and no wallet charge was made.":"تم التحقق من أسعار الخدمة. لم تُرسل بيانات الهوية ولم يُخصم أي مبلغ من المحفظة.",
      "Secure customer session is still loading. Please reopen this service.":"جلسة العميل الآمنة قيد التحميل. يُرجى فتح هذه الخدمة مجدداً.",
      "Could not load provider pricing.":"تعذّر تحميل أسعار مزوّد الخدمة.",
      "Preview confirmed — activation disabled":"تم تأكيد المعاينة — التفعيل معطّل",
      "Refresh all networks":"تحديث جميع الشبكات",
      "Allow notifications":"السماح بالإشعارات",
      "Not now":"ليس الآن",
      "Enabling…":"جارٍ التفعيل…",
      "You're all caught up. New company updates will appear here.":"لقد اطلعت على كل شيء. ستظهر تحديثات الشركة الجديدة هنا.",
      "Contact Customer Support on WhatsApp":"تواصل مع دعم العملاء عبر واتساب",
      "View details":"عرض التفاصيل",
      "Mark as read":"وضع علامة كمقروء",
      "Notifications are temporarily unavailable. Please try again.":"الإشعارات غير متاحة مؤقتاً. يُرجى المحاولة مرة أخرى.",
      "Please sign in to view your notifications.":"يُرجى تسجيل الدخول لعرض إشعاراتك.",
      "Device notifications are temporarily unavailable. Your account inbox is still enabled.":"إشعارات الجهاز غير متاحة مؤقتاً. لا يزال صندوق وارد حسابك مفعّلاً.",
      "Checking airtime price…":"جارٍ التحقق من سعر الرصيد…",
      "Review airtime purchase":"مراجعة شراء الرصيد",
      "Processing airtime…":"جارٍ معالجة الرصيد…",
      "Choose bundle":"اختر الباقة",
      "No current data bundles available for network":"لا توجد باقات بيانات متاحة حالياً لهذه الشبكة",
      "Review data purchase":"مراجعة شراء البيانات",
      "Processing data…":"جارٍ معالجة البيانات…",
      "Select a plan":"اختر خطة",
      "Retrieving current data bundles…":"جارٍ استرداد باقات البيانات الحالية…",
      "Loading…":"جارٍ التحميل…",
      "Load more orders":"تحميل المزيد من الطلبات",
      "Dedicated bank account":"حساب مصرفي مخصص",
      "Wallet service connected":"خدمة المحفظة متصلة",
      "Wallet balance connected":"رصيد المحفظة متصل",
      "Wallet data could not be loaded":"تعذّر تحميل بيانات المحفظة",
      "Secure wallet service temporarily unavailable":"خدمة المحفظة الآمنة غير متاحة مؤقتاً",
      "No wallet transactions yet":"لا توجد معاملات في المحفظة حتى الآن",
      "Transaction history temporarily unavailable":"سجل المعاملات غير متاح مؤقتاً"
    }
  };
  for (const [language, terms] of Object.entries(serviceFeedbackTerms)) Object.assign(translations[language], terms);
  const accountControlTerms = {
    fr: {"Filter wallet transactions":"Filtrer les transactions du portefeuille","Search transactions":"Rechercher des transactions","Transaction type":"Type de transaction","All activity":"Toute l’activité","Money in":"Entrées d’argent","Money out":"Sorties d’argent","Transaction status":"État de la transaction","All statuses":"Tous les états","Completed":"Terminé","Reversed":"Annulé","Country":"Pays","Wallet currency: Nigerian naira":"Devise du portefeuille : naira nigérian","Dedicated bank account details":"Coordonnées du compte bancaire dédié"},
    ha: {"Filter wallet transactions":"Tace cinikayen walat","Search transactions":"Nemo cinikaye","Transaction type":"Nau'in ciniki","All activity":"Dukkan ayyuka","Money in":"Kuɗin da aka shigo da su","Money out":"Kuɗin da aka fitar","Transaction status":"Matsayin ciniki","All statuses":"Dukkan matsayi","Completed":"An kammala","Reversed":"An mayar","Country":"Ƙasa","Wallet currency: Nigerian naira":"Kuɗin walat: Naira ta Najeriya","Dedicated bank account details":"Bayanan asusun banki na musamman"},
    yo: {"Filter wallet transactions":"Ṣàlẹ̀ àwọn ìṣòwò àpamọ́ owó","Search transactions":"Wá àwọn ìṣòwò","Transaction type":"Irú ìṣòwò","All activity":"Gbogbo ìṣe","Money in":"Owó tó wọlé","Money out":"Owó tó jáde","Transaction status":"Ipò ìṣòwò","All statuses":"Gbogbo ipò","Completed":"Ti parí","Reversed":"Ti yí padà","Country":"Orílẹ̀-èdè","Wallet currency: Nigerian naira":"Owó àpamọ́: Nàírà Nàìjíríà","Dedicated bank account details":"Àlàyé àkọọ́lẹ̀ báńkì pàtó"},
    ig: {"Filter wallet transactions":"Nyocha azụmahịa obere akpa","Search transactions":"Chọọ azụmahịa","Transaction type":"Ụdị azụmahịa","All activity":"Ọrụ niile","Money in":"Ego batara","Money out":"Ego pụtara","Transaction status":"Ọnọdụ azụmahịa","All statuses":"Ọnọdụ niile","Completed":"Emechaala","Reversed":"Eweghachila azụ","Country":"Mba","Wallet currency: Nigerian naira":"Ego obere akpa: Naira Naịjirịa","Dedicated bank account details":"Nkọwa akaụntụ ụlọ akụ pụrụ iche"},
    ar: {"Filter wallet transactions":"تصفية معاملات المحفظة","Search transactions":"البحث عن المعاملات","Transaction type":"نوع المعاملة","All activity":"كل الأنشطة","Money in":"الأموال الواردة","Money out":"الأموال الصادرة","Transaction status":"حالة المعاملة","All statuses":"كل الحالات","Completed":"مكتملة","Reversed":"معكوسة","Country":"البلد","Wallet currency: Nigerian naira":"عملة المحفظة: النايرا النيجيرية","Dedicated bank account details":"تفاصيل الحساب المصرفي المخصص"}
  };
  for (const [language, terms] of Object.entries(accountControlTerms)) Object.assign(translations[language], terms);

  const accountRuntimeTerms = {
    fr: {
      "Never miss an ARFTECH update":"Ne manquez aucune actualité ARFTECH",
      "Get notified about new products, restocks, homepage announcements and useful platform updates. You can change your preferences at any time.":"Recevez des notifications sur les nouveaux produits, les réapprovisionnements, les annonces de la page d’accueil et les mises à jour utiles. Vous pouvez modifier vos préférences à tout moment.",
      "Your phone or browser may ask you to confirm. Device alerts can only be enabled with your approval.":"Votre téléphone ou navigateur peut vous demander une confirmation. Les alertes de l’appareil ne peuvent être activées qu’avec votre accord.",
      "We couldn't save your notification choice. Please try again.":"Nous n’avons pas pu enregistrer votre choix de notification. Veuillez réessayer.",
      "Notification settings could not be loaded just now.":"Les paramètres de notification n’ont pas pu être chargés pour le moment.",
      "Could not update this notification.":"Impossible de mettre à jour cette notification.",
      "Sign in again before saving a profile photo. No photo was uploaded.":"Reconnectez-vous avant d’enregistrer une photo de profil. Aucune photo n’a été envoyée.",
      "Choose a JPG, PNG or WebP photo no larger than 2 MB.":"Choisissez une photo JPG, PNG ou WebP de 2 Mo maximum.",
      "Your profile photo is saved on this device for this account only. It has not been uploaded.":"Votre photo de profil est enregistrée uniquement sur cet appareil pour ce compte. Elle n’a pas été envoyée.",
      "This browser could not save the photo locally. Your profile details were not changed.":"Ce navigateur n’a pas pu enregistrer la photo localement. Les informations de votre profil n’ont pas été modifiées.",
      "The photo could not be read. Please choose another image.":"La photo n’a pas pu être lue. Veuillez choisir une autre image.",
      "Your profile photo for this account has been removed from this device.":"La photo de profil de ce compte a été supprimée de cet appareil.",
      "Order progress":"Suivi de commande",
      "Payment confirmation, stock processing and dispatch are separate steps. Dispatch is shown only after ARFTECH records dispatch.":"La confirmation du paiement, le traitement du stock et l’expédition sont des étapes distinctes. L’expédition n’est affichée qu’après son enregistrement par ARFTECH.",
      "YOUR ARFTECH ACCOUNT":"VOTRE COMPTE ARFTECH",
      "Shopping transaction history":"Historique des achats",
      "Review your previous orders, payment confirmation, stock processing and dispatch updates.":"Consultez vos commandes précédentes, les confirmations de paiement, le traitement du stock et les mises à jour d’expédition.",
      "Load older transactions":"Charger les anciennes transactions",
      "No orders yet":"Aucune commande pour le moment",
      "Explore Unique Store":"Découvrir la boutique Unique",
      "Awaiting provider confirmation":"En attente de confirmation du fournisseur",
      "Order total":"Total de la commande",
      "Actual dispatch batch details":"Détails réels du lot d’expédition",
      "Not recorded":"Non enregistré",
      "View all transactions":"Voir toutes les transactions",
      "Add money to wallet":"Ajouter de l’argent au portefeuille",
      "Choose an amount, continue to secure Paystack Checkout, then return here for automatic payment verification.":"Choisissez un montant, poursuivez vers le paiement sécurisé Paystack, puis revenez ici pour la vérification automatique.",
      "Minimum ₦100 · Maximum ₦1,000,000 per checkout":"Minimum ₦100 · Maximum ₦1 000 000 par paiement",
      "Dedicated bank account":"Compte bancaire dédié",
      "Transfer to this account to fund your ARFTECH Wallet. Your balance updates after Paystack confirms the payment.":"Effectuez un virement vers ce compte pour approvisionner votre portefeuille ARFTECH. Votre solde sera mis à jour après confirmation du paiement par Paystack.",
      "Wallet top-ups are credited only after Paystack confirms the payment. ARFTECH cannot manually add funds to your balance.":"Les recharges du portefeuille ne sont créditées qu’après confirmation du paiement par Paystack. ARFTECH ne peut pas ajouter manuellement des fonds à votre solde.",
      "Your posted wallet activity will appear here.":"Vos opérations de portefeuille validées apparaîtront ici."
    },
    ha: {
      "Never miss an ARFTECH update":"Kada ka rasa sabuwar sanarwar ARFTECH",
      "Get notified about new products, restocks, homepage announcements and useful platform updates. You can change your preferences at any time.":"A sanar da kai game da sabbin kaya, dawowar kaya, sanarwar shafin farko da muhimman sabuntawa. Za ka iya canza zaɓinka a kowane lokaci.",
      "Your phone or browser may ask you to confirm. Device alerts can only be enabled with your approval.":"Wayarka ko burauzarka na iya neman ka tabbatar. Ana kunna sanarwar na'ura ne kawai da izininka.",
      "We couldn't save your notification choice. Please try again.":"Ba mu iya ajiye zaɓin sanarwarka ba. Da fatan za a sake gwadawa.",
      "Notification settings could not be loaded just now.":"An kasa ɗauko saitunan sanarwa a yanzu.",
      "Could not update this notification.":"An kasa sabunta wannan sanarwa.",
      "Sign in again before saving a profile photo. No photo was uploaded.":"Sake shiga kafin ajiye hoton bayanin martaba. Ba a loda hoto ba.",
      "Choose a JPG, PNG or WebP photo no larger than 2 MB.":"Zaɓi hoton JPG, PNG ko WebP wanda bai wuce 2 MB ba.",
      "Your profile photo is saved on this device for this account only. It has not been uploaded.":"An ajiye hoton bayanin martabarka a wannan na'ura don wannan asusu kawai. Ba a loda shi ba.",
      "This browser could not save the photo locally. Your profile details were not changed.":"Wannan burauza ba ta iya ajiye hoton a na'urar ba. Ba a canza bayanan martabarka ba.",
      "The photo could not be read. Please choose another image.":"An kasa karanta hoton. Da fatan za a zaɓi wani hoto.",
      "Your profile photo for this account has been removed from this device.":"An cire hoton bayanin martabar wannan asusu daga wannan na'ura.",
      "Order progress":"Ci gaban oda",
      "Payment confirmation, stock processing and dispatch are separate steps. Dispatch is shown only after ARFTECH records dispatch.":"Tabbatar da biyan kuɗi, sarrafa kaya da aikawa matakai ne daban. Ana nuna aikawa ne bayan ARFTECH ta rubuta cewa an aika.",
      "YOUR ARFTECH ACCOUNT":"ASUSUN ARFTECH ƊINKA",
      "Shopping transaction history":"Tarihin sayayya",
      "Review your previous orders, payment confirmation, stock processing and dispatch updates.":"Duba odar da ka yi a baya, tabbacin biyan kuɗi, sarrafa kaya da sabbin bayanan aikawa.",
      "Load older transactions":"Ɗauko tsoffin cinikaye",
      "No orders yet":"Babu oda tukuna",
      "Explore Unique Store":"Duba Shagon Unique",
      "Awaiting provider confirmation":"Ana jiran tabbacin mai samarwa",
      "Order total":"Jimillar oda",
      "Actual dispatch batch details":"Cikakkun bayanan rukunin aikawa na gaskiya",
      "Not recorded":"Ba a rubuta ba",
      "View all transactions":"Duba dukkan cinikaye",
      "Add money to wallet":"Ƙara kuɗi a walat",
      "Choose an amount, continue to secure Paystack Checkout, then return here for automatic payment verification.":"Zaɓi adadi, ci gaba zuwa amintaccen biyan Paystack, sannan ka dawo nan domin tabbatar da biyan kuɗi ta atomatik.",
      "Minimum ₦100 · Maximum ₦1,000,000 per checkout":"Mafi ƙaranci ₦100 · Mafi yawa ₦1,000,000 a kowane biya",
      "Dedicated bank account":"Asusun banki na musamman",
      "Transfer to this account to fund your ARFTECH Wallet. Your balance updates after Paystack confirms the payment.":"Tura kuɗi zuwa wannan asusu domin cika walat ɗin ARFTECH. Ma'auninka zai sabunta bayan Paystack ta tabbatar da biyan kuɗin.",
      "Wallet top-ups are credited only after Paystack confirms the payment. ARFTECH cannot manually add funds to your balance.":"Ana saka kuɗin walat ne bayan Paystack ta tabbatar da biya. ARFTECH ba za ta iya ƙara kuɗi da hannu a ma'auninka ba.",
      "Your posted wallet activity will appear here.":"Ayyukan walat da aka tabbatar za su bayyana a nan."
    },
    yo: {
      "Never miss an ARFTECH update":"Má ṣe pàdánù ìròyìn ARFTECH kankan",
      "Get notified about new products, restocks, homepage announcements and useful platform updates. You can change your preferences at any time.":"Gba ìfitónilétí nípa àwọn ọjà tuntun, ọjà tó tún dé, ìkéde ojúlé àkọ́kọ́ àti àwọn àtúnṣe tó wúlò. O lè yí àwọn àṣàyàn rẹ padà nígbàkigbà.",
      "Your phone or browser may ask you to confirm. Device alerts can only be enabled with your approval.":"Fóònù tàbí ẹ̀rọ aṣàwárí rẹ lè béèrè ìmúdájú. A lè tan ìfitónilétí ẹ̀rọ nìkan pẹ̀lú ìfọwọ́sí rẹ.",
      "We couldn't save your notification choice. Please try again.":"A kò lè fi àṣàyàn ìfitónilétí rẹ pamọ́. Jọ̀wọ́ tún gbìyànjú.",
      "Notification settings could not be loaded just now.":"A kò lè ṣí àwọn ètò ìfitónilétí báyìí.",
      "Could not update this notification.":"A kò lè ṣe àtúnṣe ìfitónilétí yìí.",
      "Sign in again before saving a profile photo. No photo was uploaded.":"Wọlé lẹ́ẹ̀kan sí i kí o tó fi fọ́tò àkọọ́lẹ̀ pamọ́. A kò gbé fọ́tò kankan sókè.",
      "Choose a JPG, PNG or WebP photo no larger than 2 MB.":"Yan fọ́tò JPG, PNG tàbí WebP tí kò ju 2 MB lọ.",
      "Your profile photo is saved on this device for this account only. It has not been uploaded.":"A fi fọ́tò àkọọ́lẹ̀ rẹ pamọ́ sórí ẹ̀rọ yìí fún àkọọ́lẹ̀ yìí nìkan. A kò gbé e sókè.",
      "This browser could not save the photo locally. Your profile details were not changed.":"Ẹ̀rọ aṣàwárí yìí kò lè fi fọ́tò pamọ́ sí ẹ̀rọ. A kò yí àlàyé àkọọ́lẹ̀ rẹ padà.",
      "The photo could not be read. Please choose another image.":"A kò lè ka fọ́tò náà. Jọ̀wọ́ yan àwòrán míì.",
      "Your profile photo for this account has been removed from this device.":"A ti yọ fọ́tò àkọọ́lẹ̀ yìí kúrò lórí ẹ̀rọ yìí.",
      "Order progress":"Ìlọsíwájú àṣẹ",
      "Payment confirmation, stock processing and dispatch are separate steps. Dispatch is shown only after ARFTECH records dispatch.":"Ìmúdájú ìsanwó, ṣíṣe ọjà àti fífi ránṣẹ́ jẹ́ ìgbésẹ̀ ọ̀tọ̀ọ̀tọ̀. A ó fi fífi ránṣẹ́ hàn lẹ́yìn tí ARFTECH bá forúkọ rẹ̀ sílẹ̀.",
      "YOUR ARFTECH ACCOUNT":"ÀKỌỌ́LẸ̀ ARFTECH RẸ",
      "Shopping transaction history":"Ìtàn àwọn ìṣòwò ríra",
      "Review your previous orders, payment confirmation, stock processing and dispatch updates.":"Ṣàyẹ̀wò àwọn àṣẹ rẹ tẹ́lẹ̀, ìmúdájú ìsanwó, ṣíṣe ọjà àti àwọn àtúnṣe fífi ránṣẹ́.",
      "Load older transactions":"Gba àwọn ìṣòwò àtijọ́",
      "No orders yet":"Kò tíì sí àṣẹ kankan",
      "Explore Unique Store":"Ṣàwárí Ilé Ìtajà Unique",
      "Awaiting provider confirmation":"Ń dúró de ìmúdájú olùpèsè",
      "Order total":"Àpapọ̀ iye àṣẹ",
      "Actual dispatch batch details":"Àlàyé ìdìpọ̀ fífi ránṣẹ́ gangan",
      "Not recorded":"A kò kọ sílẹ̀",
      "View all transactions":"Wo gbogbo àwọn ìṣòwò",
      "Add money to wallet":"Fi owó kún àpamọ́",
      "Choose an amount, continue to secure Paystack Checkout, then return here for automatic payment verification.":"Yan iye owó, tẹ̀síwájú sí ìsanwó Paystack tó ní ààbò, lẹ́yìn náà padà síbí fún ìmúdájú ìsanwó aládàáṣe.",
      "Minimum ₦100 · Maximum ₦1,000,000 per checkout":"Ó kéré jù ₦100 · Ó pọ̀ jù ₦1,000,000 fún ìsanwó kọ̀ọ̀kan",
      "Dedicated bank account":"Àkọọ́lẹ̀ báńkì pàtó",
      "Transfer to this account to fund your ARFTECH Wallet. Your balance updates after Paystack confirms the payment.":"Fi owó ránṣẹ́ sí àkọọ́lẹ̀ yìí láti fi owó kún àpamọ́ ARFTECH rẹ. Ìwọ̀ntúnwọ̀nsì yóò yí padà lẹ́yìn ìmúdájú Paystack.",
      "Wallet top-ups are credited only after Paystack confirms the payment. ARFTECH cannot manually add funds to your balance.":"A kì í fi owó kún àpamọ́ títí Paystack yóò fi fìdí ìsanwó múlẹ̀. ARFTECH kò lè fi owó kún ìwọ̀ntúnwọ̀nsì rẹ pẹ̀lú ọwọ́.",
      "Your posted wallet activity will appear here.":"Àwọn ìṣòwò àpamọ́ tí a ti fìdí múlẹ̀ yóò hàn níbí."
    },
    ig: {
      "Never miss an ARFTECH update":"Echefula ozi ọhụrụ ARFTECH",
      "Get notified about new products, restocks, homepage announcements and useful platform updates. You can change your preferences at any time.":"Nweta ọkwa gbasara ngwaahịa ọhụrụ, ngwaahịa lọghachiri, ọkwa ihu ụlọ na mmelite bara uru. Ị nwere ike ịgbanwe nhọrọ gị mgbe ọ bụla.",
      "Your phone or browser may ask you to confirm. Device alerts can only be enabled with your approval.":"Ekwentị gị ma ọ bụ ihe nchọgharị nwere ike ịrịọ ka i kwenye. A ga-eme ka ọkwa ngwaọrụ rụọ ọrụ naanị ma i kwenye.",
      "We couldn't save your notification choice. Please try again.":"Anyị enweghị ike ịchekwa nhọrọ ọkwa gị. Biko nwaa ọzọ.",
      "Notification settings could not be loaded just now.":"Enweghị ike ibudata ntọala ọkwa ugbu a.",
      "Could not update this notification.":"Enweghị ike imelite ọkwa a.",
      "Sign in again before saving a profile photo. No photo was uploaded.":"Banye ọzọ tupu ịchekwa foto profaịlụ. Ebughị foto ọ bụla.",
      "Choose a JPG, PNG or WebP photo no larger than 2 MB.":"Họrọ foto JPG, PNG ma ọ bụ WebP nke na-erughị 2 MB.",
      "Your profile photo is saved on this device for this account only. It has not been uploaded.":"Echekwara foto profaịlụ gị na ngwaọrụ a maka akaụntụ a naanị. Ebughị ya n'ịntanetị.",
      "This browser could not save the photo locally. Your profile details were not changed.":"Ihe nchọgharị a enweghị ike ịchekwa foto na ngwaọrụ. Agbanwebeghị nkọwa profaịlụ gị.",
      "The photo could not be read. Please choose another image.":"Enweghị ike ịgụ foto ahụ. Biko họrọ foto ọzọ.",
      "Your profile photo for this account has been removed from this device.":"Ewepụla foto profaịlụ akaụntụ a na ngwaọrụ a.",
      "Order progress":"Ọganihu iwu",
      "Payment confirmation, stock processing and dispatch are separate steps. Dispatch is shown only after ARFTECH records dispatch.":"Nkwenye ịkwụ ụgwọ, nhazi ngwaahịa na izipu bụ usoro dị iche iche. A ga-egosi izipu naanị mgbe ARFTECH dekọrọ ya.",
      "YOUR ARFTECH ACCOUNT":"AKAỤNTỤ ARFTECH GỊ",
      "Shopping transaction history":"Akụkọ azụmahịa ịzụ ahịa",
      "Review your previous orders, payment confirmation, stock processing and dispatch updates.":"Lelee iwu gara aga, nkwenye ịkwụ ụgwọ, nhazi ngwaahịa na mmelite izipu.",
      "Load older transactions":"Bubata azụmahịa ochie",
      "No orders yet":"Enweghị iwu ugbu a",
      "Explore Unique Store":"Chọpụta Ụlọ Ahịa Unique",
      "Awaiting provider confirmation":"Na-eche nkwenye onye na-eweta ọrụ",
      "Order total":"Ngụkọta iwu",
      "Actual dispatch batch details":"Nkọwa otu mbupu n'ezie",
      "Not recorded":"Edekọbeghị",
      "View all transactions":"Lee azụmahịa niile",
      "Add money to wallet":"Tinye ego na obere akpa",
      "Choose an amount, continue to secure Paystack Checkout, then return here for automatic payment verification.":"Họrọ ego, gaa n'ihu na ịkwụ ụgwọ Paystack echekwara, wee laghachi ebe a ka a nyochaa ịkwụ ụgwọ ozugbo.",
      "Minimum ₦100 · Maximum ₦1,000,000 per checkout":"Kacha nta ₦100 · Kacha elu ₦1,000,000 maka ịkwụ ụgwọ ọ bụla",
      "Dedicated bank account":"Akaụntụ ụlọ akụ pụrụ iche",
      "Transfer to this account to fund your ARFTECH Wallet. Your balance updates after Paystack confirms the payment.":"Ziga ego na akaụntụ a iji tinye ego na obere akpa ARFTECH gị. Nguzozi ga-emelite mgbe Paystack kwadoro ịkwụ ụgwọ ahụ.",
      "Wallet top-ups are credited only after Paystack confirms the payment. ARFTECH cannot manually add funds to your balance.":"A na-etinye ego obere akpa naanị mgbe Paystack kwadoro ịkwụ ụgwọ. ARFTECH enweghị ike iji aka tinye ego na nguzozi gị.",
      "Your posted wallet activity will appear here.":"Ọrụ obere akpa akwadoro ga-apụta ebe a."
    },
    ar: {
      "Never miss an ARFTECH update":"لا تفوّت أي تحديث من ARFTECH",
      "Get notified about new products, restocks, homepage announcements and useful platform updates. You can change your preferences at any time.":"احصل على إشعارات بالمنتجات الجديدة وإعادة توفر المنتجات وإعلانات الصفحة الرئيسية وتحديثات المنصة المفيدة. يمكنك تغيير تفضيلاتك في أي وقت.",
      "Your phone or browser may ask you to confirm. Device alerts can only be enabled with your approval.":"قد يطلب منك هاتفك أو متصفحك التأكيد. لا يمكن تفعيل تنبيهات الجهاز إلا بموافقتك.",
      "We couldn't save your notification choice. Please try again.":"تعذّر حفظ اختيار الإشعارات. يُرجى المحاولة مرة أخرى.",
      "Notification settings could not be loaded just now.":"تعذّر تحميل إعدادات الإشعارات حالياً.",
      "Could not update this notification.":"تعذّر تحديث هذا الإشعار.",
      "Sign in again before saving a profile photo. No photo was uploaded.":"سجّل الدخول مجدداً قبل حفظ صورة الملف الشخصي. لم يتم رفع أي صورة.",
      "Choose a JPG, PNG or WebP photo no larger than 2 MB.":"اختر صورة JPG أو PNG أو WebP لا يتجاوز حجمها 2 ميغابايت.",
      "Your profile photo is saved on this device for this account only. It has not been uploaded.":"تم حفظ صورة ملفك الشخصي على هذا الجهاز لهذا الحساب فقط. لم يتم رفعها.",
      "This browser could not save the photo locally. Your profile details were not changed.":"تعذّر على هذا المتصفح حفظ الصورة محلياً. لم تتغير بيانات ملفك الشخصي.",
      "The photo could not be read. Please choose another image.":"تعذّرت قراءة الصورة. يُرجى اختيار صورة أخرى.",
      "Your profile photo for this account has been removed from this device.":"تمت إزالة صورة الملف الشخصي لهذا الحساب من هذا الجهاز.",
      "Order progress":"تقدم الطلب",
      "Payment confirmation, stock processing and dispatch are separate steps. Dispatch is shown only after ARFTECH records dispatch.":"تأكيد الدفع وتجهيز المخزون والإرسال خطوات منفصلة. لا يظهر الإرسال إلا بعد تسجيله لدى ARFTECH.",
      "YOUR ARFTECH ACCOUNT":"حسابك لدى ARFTECH",
      "Shopping transaction history":"سجل عمليات الشراء",
      "Review your previous orders, payment confirmation, stock processing and dispatch updates.":"راجع طلباتك السابقة وتأكيدات الدفع وتجهيز المخزون وتحديثات الإرسال.",
      "Load older transactions":"تحميل المعاملات الأقدم",
      "No orders yet":"لا توجد طلبات بعد",
      "Explore Unique Store":"استكشف متجر Unique",
      "Awaiting provider confirmation":"بانتظار تأكيد مزوّد الخدمة",
      "Order total":"إجمالي الطلب",
      "Actual dispatch batch details":"تفاصيل دفعة الإرسال الفعلية",
      "Not recorded":"غير مسجل",
      "View all transactions":"عرض جميع المعاملات",
      "Add money to wallet":"إضافة أموال إلى المحفظة",
      "Choose an amount, continue to secure Paystack Checkout, then return here for automatic payment verification.":"اختر مبلغاً، ثم تابع إلى صفحة الدفع الآمنة من Paystack، وبعدها عُد إلى هنا للتحقق التلقائي من الدفع.",
      "Minimum ₦100 · Maximum ₦1,000,000 per checkout":"الحد الأدنى ₦100 · الحد الأقصى ₦1,000,000 لكل عملية دفع",
      "Dedicated bank account":"حساب مصرفي مخصص",
      "Transfer to this account to fund your ARFTECH Wallet. Your balance updates after Paystack confirms the payment.":"حوّل الأموال إلى هذا الحساب لتمويل محفظة ARFTECH. يتم تحديث رصيدك بعد تأكيد Paystack للدفع.",
      "Wallet top-ups are credited only after Paystack confirms the payment. ARFTECH cannot manually add funds to your balance.":"لا تُضاف الأموال إلى المحفظة إلا بعد تأكيد Paystack للدفع. لا تستطيع ARFTECH إضافة الأموال إلى رصيدك يدوياً.",
      "Your posted wallet activity will appear here.":"ستظهر هنا أنشطة محفظتك المسجلة."
    }
  };
  for (const [language, terms] of Object.entries(accountRuntimeTerms)) Object.assign(translations[language], terms);

  const accountFinancialTerms = {
  "fr": {
    "Wallet funding could not be started.": "Le financement du portefeuille n’a pas pu démarrer.",
    "That payment reference is not in the expected ARFTECH format.": "Cette référence de paiement n’est pas au format ARFTECH attendu.",
    "Checking this payment directly with Paystack. No new payment is being initiated.": "Vérification directe de ce paiement auprès de Paystack. Aucun nouveau paiement n’est lancé.",
    "We could not verify this payment. Please contact support before paying again.": "Nous n’avons pas pu vérifier ce paiement. Veuillez contacter le support avant de payer à nouveau.",
    "Refresh balance & activity": "Actualiser le solde et l’activité",
    "Refreshing…": "Actualisation…",
    "Confirming your Paystack payment…": "Confirmation de votre paiement Paystack…",
    "We could not confirm the payment yet. Your wallet will update after Paystack verification.": "Nous n’avons pas encore pu confirmer le paiement. Votre portefeuille sera mis à jour après vérification par Paystack.",
    "No wallet transactions yet": "Aucune transaction de portefeuille pour le moment",
    "Transaction history is temporarily unavailable": "L’historique des transactions est temporairement indisponible",
    "Your wallet balance is connected. Please refresh to try loading activity again.": "Votre solde de portefeuille est connecté. Veuillez actualiser pour réessayer de charger l’activité.",
    "Wallet is not connected yet": "Le portefeuille n’est pas encore connecté",
    "Secure wallet service is temporarily unavailable.": "Le service sécurisé du portefeuille est temporairement indisponible.",
    "Wallet details could not be loaded. Please try again.": "Les informations du portefeuille n’ont pas pu être chargées. Veuillez réessayer.",
    "Enter a valid 11-digit Nigerian number and an amount from ₦100 to ₦5,000.": "Saisissez un numéro nigérian valide à 11 chiffres et un montant compris entre ₦100 et ₦5 000.",
    "Airtime price and network readiness could not be verified. No wallet funds were used.": "Le prix du crédit et la disponibilité du réseau n’ont pas pu être vérifiés. Aucun fonds du portefeuille n’a été utilisé.",
    "Processing your airtime request securely. Please do not close this page.": "Traitement sécurisé de votre demande de crédit. Ne fermez pas cette page.",
    "Your airtime purchase was successful.": "Votre achat de crédit a réussi.",
    "The airtime request was not completed. Your wallet reservation was released.": "La demande de crédit n’a pas abouti. La réservation de votre portefeuille a été libérée.",
    "Your data purchase was successful.": "Votre achat de données a réussi.",
    "The data purchase was not completed. Your wallet reservation was released.": "L’achat de données n’a pas abouti. La réservation de votre portefeuille a été libérée.",
    "Your data request is still being confirmed. Do not submit another purchase.": "Votre demande de données est toujours en cours de confirmation. Ne soumettez pas un autre achat.",
    "No current data bundles are available for this network.": "Aucun forfait de données n’est actuellement disponible pour ce réseau.",
    "Recipient phone number": "Numéro de téléphone du destinataire",
    "Regular data": "Données standard",
    "Price pending": "Prix en attente",
    "Not yet available": "Pas encore disponible",
    "Loading current MTN, Airtel, Glo and 9mobile data bundles. Prices use ARFTECH’s approved 5% data markup. Purchases open only when a network is verified and activated.": "Chargement des forfaits de données MTN, Airtel, Glo et 9mobile. Les prix incluent la majoration de données de 5 % approuvée par ARFTECH. Les achats ne sont ouverts qu’après vérification et activation du réseau.",
    "Profile details could not be loaded yet.": "Les informations du profil n’ont pas encore pu être chargées.",
    "Your profile has been saved.": "Votre profil a été enregistré.",
    "Profile could not be saved.": "Le profil n’a pas pu être enregistré.",
    "Customer identity could not be verified:": "L’identité du client n’a pas pu être vérifiée :",
    "Checking whether you are already signed in.": "Vérification de votre connexion actuelle.",
    "We could not check your session just now. Please try again.": "Nous n’avons pas pu vérifier votre session pour le moment. Veuillez réessayer.",
    "Your customer profile is ready.": "Votre profil client est prêt.",
    "Your account is active. We’ll finish saving your profile when the secure service is available.": "Votre compte est actif. Nous terminerons l’enregistrement de votre profil lorsque le service sécurisé sera disponible.",
    "Enter your first name and surname. Other name is optional.": "Saisissez votre prénom et votre nom. Le deuxième prénom est facultatif.",
    "Creating your ARFTECH customer account…": "Création de votre compte client ARFTECH…",
    "Signing in…": "Connexion…",
    "Your account has been created. Opening your customer account…": "Votre compte a été créé. Ouverture de votre espace client…",
    "Signed in successfully.": "Connexion réussie.",
    "Enter your email address first.": "Saisissez d’abord votre adresse e-mail.",
    "If an account exists for that email, a password-reset code will be sent.": "Si un compte existe pour cette adresse, un code de réinitialisation sera envoyé.",
    "Enter the code and a new password of at least 8 characters.": "Saisissez le code et un nouveau mot de passe d’au moins 8 caractères.",
    "Your password has been reset. Sign in with your new password.": "Votre mot de passe a été réinitialisé. Connectez-vous avec votre nouveau mot de passe.",
    "Connecting to Google…": "Connexion à Google…",
    "You have signed out.": "Vous êtes déconnecté.",
    "Refresh status": "Actualiser le statut",
    "Refresh activity": "Actualiser l’activité"
  },
  "ha": {
    "Wallet funding could not be started.": "An kasa fara saka kuɗi a walat.",
    "That payment reference is not in the expected ARFTECH format.": "Wannan lambar biyan kuɗi ba ta cikin tsarin ARFTECH da ake tsammani.",
    "Checking this payment directly with Paystack. No new payment is being initiated.": "Ana tabbatar da wannan biyan kuɗi kai tsaye ta Paystack. Ba a fara wani sabon biya ba.",
    "We could not verify this payment. Please contact support before paying again.": "An kasa tabbatar da wannan biyan kuɗi. Tuntuɓi tallafi kafin sake biya.",
    "Refresh balance & activity": "Sabunta ma'auni da ayyuka",
    "Refreshing…": "Ana sabuntawa…",
    "Confirming your Paystack payment…": "Ana tabbatar da biyan kuɗin Paystack…",
    "We could not confirm the payment yet. Your wallet will update after Paystack verification.": "Ba mu iya tabbatar da biyan kuɗin ba tukuna. Walat ɗinka zai sabunta bayan Paystack ta tabbatar.",
    "No wallet transactions yet": "Babu cinikin walat tukuna",
    "Transaction history is temporarily unavailable": "Tarihin ciniki ba ya samuwa na ɗan lokaci",
    "Your wallet balance is connected. Please refresh to try loading activity again.": "An haɗa ma'aunin walat ɗinka. Sabunta domin sake ɗauko ayyuka.",
    "Wallet is not connected yet": "Ba a haɗa walat tukuna",
    "Secure wallet service is temporarily unavailable.": "Sabis ɗin walat mai tsaro ba ya samuwa na ɗan lokaci.",
    "Wallet details could not be loaded. Please try again.": "An kasa ɗauko bayanan walat. Da fatan za a sake gwadawa.",
    "Enter a valid 11-digit Nigerian number and an amount from ₦100 to ₦5,000.": "Shigar da ingantaccen lambar Najeriya mai lamba 11 da adadin kuɗi daga ₦100 zuwa ₦5,000.",
    "Airtime price and network readiness could not be verified. No wallet funds were used.": "An kasa tabbatar da farashin kati da shirye-shiryen hanyar sadarwa. Ba a yi amfani da kuɗin walat ba.",
    "Processing your airtime request securely. Please do not close this page.": "Ana sarrafa buƙatar katin wayarka cikin tsaro. Kada ka rufe wannan shafi.",
    "Your airtime purchase was successful.": "Ka yi nasarar sayen kati.",
    "The airtime request was not completed. Your wallet reservation was released.": "Ba a kammala buƙatar katin ba. An saki kuɗin da aka tanada a walat.",
    "Your data purchase was successful.": "Ka yi nasarar sayen data.",
    "The data purchase was not completed. Your wallet reservation was released.": "Ba a kammala sayen data ba. An saki kuɗin da aka tanada a walat.",
    "Your data request is still being confirmed. Do not submit another purchase.": "Ana ci gaba da tabbatar da buƙatar data. Kada ka sake aika wani saye.",
    "No current data bundles are available for this network.": "Babu kunshin data na wannan hanyar sadarwa a yanzu.",
    "Recipient phone number": "Lambar wayar mai karɓa",
    "Regular data": "Data ta yau da kullum",
    "Price pending": "Ana jiran farashi",
    "Not yet available": "Ba ya samuwa tukuna",
    "Loading current MTN, Airtel, Glo and 9mobile data bundles. Prices use ARFTECH’s approved 5% data markup. Purchases open only when a network is verified and activated.": "Ana ɗauko kunshin data na MTN, Airtel, Glo da 9mobile. Farashin ya haɗa da ƙarin kashi 5% da ARFTECH ta amince da shi. Ana buɗe saye ne bayan an tabbatar kuma an kunna hanyar sadarwa.",
    "Profile details could not be loaded yet.": "An kasa ɗauko bayanan martaba tukuna.",
    "Your profile has been saved.": "An ajiye bayanan martabarka.",
    "Profile could not be saved.": "An kasa ajiye bayanan martaba.",
    "Customer identity could not be verified:": "An kasa tabbatar da shaidar abokin ciniki:",
    "Checking whether you are already signed in.": "Ana duba ko ka riga ka shiga.",
    "We could not check your session just now. Please try again.": "Ba mu iya duba zaman shigarka a yanzu ba. Da fatan za a sake gwadawa.",
    "Your customer profile is ready.": "Bayanan abokin cinikinka sun shirya.",
    "Your account is active. We’ll finish saving your profile when the secure service is available.": "Asusunka yana aiki. Za mu kammala ajiye bayanan martabarka idan amintaccen sabis ya samu.",
    "Enter your first name and surname. Other name is optional.": "Shigar da sunanka na farko da na ƙarshe. Suna na tsakiya na zaɓi ne.",
    "Creating your ARFTECH customer account…": "Ana ƙirƙirar asusun abokin cinikin ARFTECH…",
    "Signing in…": "Ana shiga…",
    "Your account has been created. Opening your customer account…": "An ƙirƙiri asusunka. Ana buɗe shafin asusunka…",
    "Signed in successfully.": "An shiga cikin nasara.",
    "Enter your email address first.": "Da fatan za a fara shigar da adireshin imel ɗinka.",
    "If an account exists for that email, a password-reset code will be sent.": "Idan akwai asusu da wannan imel, za a aika lambar sake saita kalmar sirri.",
    "Enter the code and a new password of at least 8 characters.": "Shigar da lambar da sabuwar kalmar sirri mai aƙalla haruffa 8.",
    "Your password has been reset. Sign in with your new password.": "An sake saita kalmar sirrinka. Shiga da sabuwar kalmar sirri.",
    "Connecting to Google…": "Ana haɗawa da Google…",
    "You have signed out.": "Ka fita daga asusunka.",
    "Refresh status": "Sabunta matsayi",
    "Refresh activity": "Sabunta ayyuka"
  },
  "yo": {
    "Wallet funding could not be started.": "A kò lè bẹ̀rẹ̀ fífi owó sínú àpamọ́.",
    "That payment reference is not in the expected ARFTECH format.": "Ìtọ́kasí ìsanwó yìí kò bá ìlànà ARFTECH mu.",
    "Checking this payment directly with Paystack. No new payment is being initiated.": "A ń ṣàyẹ̀wò ìsanwó yìí tààrà pẹ̀lú Paystack. A kò bẹ̀rẹ̀ ìsanwó tuntun.",
    "We could not verify this payment. Please contact support before paying again.": "A kò lè fìdí ìsanwó yìí múlẹ̀. Jọ̀wọ́ kàn sí ẹgbẹ́ ìrànlọ́wọ́ kí o tó tún sanwó.",
    "Refresh balance & activity": "Tún ìwọ̀ntúnwọ̀nsì àti ìṣe ṣe",
    "Refreshing…": "Ń tún ṣe…",
    "Confirming your Paystack payment…": "A ń fìdí ìsanwó Paystack rẹ múlẹ̀…",
    "We could not confirm the payment yet. Your wallet will update after Paystack verification.": "A kò tíì lè fìdí ìsanwó náà múlẹ̀. Àpamọ́ rẹ yóò túnṣe lẹ́yìn ìmúdájú Paystack.",
    "No wallet transactions yet": "Kò tíì sí ìṣòwò àpamọ́ owó",
    "Transaction history is temporarily unavailable": "Ìtàn ìṣòwò kò sí fún ìgbà díẹ̀",
    "Your wallet balance is connected. Please refresh to try loading activity again.": "Àpamọ́ owó rẹ ti sopọ̀. Tún ṣe láti gbìyànjú láti gba àwọn ìṣe.",
    "Wallet is not connected yet": "Àpamọ́ owó kò tíì sopọ̀",
    "Secure wallet service is temporarily unavailable.": "Iṣẹ́ àpamọ́ owó tó ní ààbò kò sí fún ìgbà díẹ̀.",
    "Wallet details could not be loaded. Please try again.": "A kò lè gba àlàyé àpamọ́ owó. Jọ̀wọ́ tún gbìyànjú.",
    "Enter a valid 11-digit Nigerian number and an amount from ₦100 to ₦5,000.": "Tẹ nọ́mbà Nàìjíríà tó péye tó ní nọ́mbà mọ́kànlá àti iye owó láàárín ₦100 sí ₦5,000.",
    "Airtime price and network readiness could not be verified. No wallet funds were used.": "A kò lè fìdí iye owó káàdì fóònù àti ìmúrasílẹ̀ nẹ́tíwọ́ọ̀kì múlẹ̀. A kò lo owó àpamọ́ rẹ.",
    "Processing your airtime request securely. Please do not close this page.": "A ń ṣe ìbéèrè káàdì fóònù rẹ ní ààbò. Má ṣe pa ojú-ewé yìí.",
    "Your airtime purchase was successful.": "O ti ra káàdì fóònù ní àṣeyọrí.",
    "The airtime request was not completed. Your wallet reservation was released.": "A kò parí ìbéèrè káàdì fóònù náà. A ti dá owó tí a fi pamọ́ sí àpamọ́ rẹ padà.",
    "Your data purchase was successful.": "O ti ra dátà ní àṣeyọrí.",
    "The data purchase was not completed. Your wallet reservation was released.": "A kò parí ríra dátà náà. A ti dá owó tí a fi pamọ́ sí àpamọ́ rẹ padà.",
    "Your data request is still being confirmed. Do not submit another purchase.": "A ṣì ń fìdí ìbéèrè dátà rẹ múlẹ̀. Má ṣe fi ìbéèrè ríra mìíràn ránṣẹ́.",
    "No current data bundles are available for this network.": "Kò sí ìdìpọ̀ dátà tó wà fún nẹ́tíwọ́ọ̀kì yìí lọ́wọ́lọ́wọ́.",
    "Recipient phone number": "Nọ́mbà fóònù olùgbà",
    "Regular data": "Dátà déédéé",
    "Price pending": "Ń dúró de iye owó",
    "Not yet available": "Kò tíì sí",
    "Loading current MTN, Airtel, Glo and 9mobile data bundles. Prices use ARFTECH’s approved 5% data markup. Purchases open only when a network is verified and activated.": "A ń gba àwọn ìdìpọ̀ dátà MTN, Airtel, Glo àti 9mobile. Iye owó ní àfikún dátà 5% tí ARFTECH fọwọ́ sí. Rírà yóò ṣí lẹ́yìn ìmúdájú àti mímú nẹ́tíwọ́ọ̀kì ṣiṣẹ́.",
    "Profile details could not be loaded yet.": "A kò tíì lè gba àlàyé àkọọ́lẹ̀ rẹ.",
    "Your profile has been saved.": "A ti fi àlàyé àkọọ́lẹ̀ rẹ pamọ́.",
    "Profile could not be saved.": "A kò lè fi àlàyé àkọọ́lẹ̀ pamọ́.",
    "Customer identity could not be verified:": "A kò lè fìdí ìdánimọ̀ oníbàárà múlẹ̀:",
    "Checking whether you are already signed in.": "A ń ṣàyẹ̀wò bóyá o ti wọlé tẹ́lẹ̀.",
    "We could not check your session just now. Please try again.": "A kò lè ṣàyẹ̀wò ìgbà ìbánisọ̀rọ̀ rẹ báyìí. Jọ̀wọ́ tún gbìyànjú.",
    "Your customer profile is ready.": "Àkọọ́lẹ̀ oníbàárà rẹ ti ṣetán.",
    "Your account is active. We’ll finish saving your profile when the secure service is available.": "Àkọọ́lẹ̀ rẹ ń ṣiṣẹ́. A ó parí fífi àlàyé rẹ pamọ́ nígbà tí iṣẹ́ ààbò bá wà.",
    "Enter your first name and surname. Other name is optional.": "Tẹ orúkọ àkọ́kọ́ àti orúkọ ìdílé rẹ. Orúkọ àárín kì í ṣe dandan.",
    "Creating your ARFTECH customer account…": "A ń dá àkọọ́lẹ̀ oníbàárà ARFTECH rẹ sílẹ̀…",
    "Signing in…": "Ń wọlé…",
    "Your account has been created. Opening your customer account…": "A ti dá àkọọ́lẹ̀ rẹ sílẹ̀. A ń ṣí àkọọ́lẹ̀ oníbàárà rẹ…",
    "Signed in successfully.": "O ti wọlé dáadáa.",
    "Enter your email address first.": "Jọ̀wọ́ kọ àdírẹ́sì ímeèlì rẹ kọ́kọ́.",
    "If an account exists for that email, a password-reset code will be sent.": "Tí àkọọ́lẹ̀ bá wà fún ímeèlì yẹn, a ó fi kóòdù àtúnṣe ọ̀rọ̀ aṣínà ránṣẹ́.",
    "Enter the code and a new password of at least 8 characters.": "Tẹ kóòdù náà àti ọ̀rọ̀ aṣínà tuntun tó ní ó kéré tán lẹ́tà mẹ́jọ.",
    "Your password has been reset. Sign in with your new password.": "A ti tún ọ̀rọ̀ aṣínà rẹ ṣe. Wọlé pẹ̀lú ọ̀rọ̀ aṣínà tuntun.",
    "Connecting to Google…": "Ń sopọ̀ mọ́ Google…",
    "You have signed out.": "O ti jáde.",
    "Refresh status": "Tún ipò ṣe",
    "Refresh activity": "Tún iṣẹ́ ṣe"
  },
  "ig": {
    "Wallet funding could not be started.": "Enweghị ike ịmalite itinye ego na obere akpa.",
    "That payment reference is not in the expected ARFTECH format.": "Ntụaka ịkwụ ụgwọ a adabaghị n'ụdị ARFTECH a tụrụ anya ya.",
    "Checking this payment directly with Paystack. No new payment is being initiated.": "A na-enyocha ịkwụ ụgwọ a ozugbo na Paystack. A naghị amalite ịkwụ ụgwọ ọhụrụ.",
    "We could not verify this payment. Please contact support before paying again.": "Enweghị ike ikwenye ịkwụ ụgwọ a. Biko kpọtụrụ nkwado tupu ịkwụ ụgwọ ọzọ.",
    "Refresh balance & activity": "Melite nguzozi na ọrụ",
    "Refreshing…": "A na-emelite…",
    "Confirming your Paystack payment…": "A na-akwado ịkwụ ụgwọ Paystack gị…",
    "We could not confirm the payment yet. Your wallet will update after Paystack verification.": "Anyị enwebeghị ike ikwenye ịkwụ ụgwọ ahụ. Obere akpa gị ga-emelite mgbe Paystack kwadoro ya.",
    "No wallet transactions yet": "Enweghị azụmahịa obere akpa ugbu a",
    "Transaction history is temporarily unavailable": "Akụkọ azụmahịa adịghị nwa oge",
    "Your wallet balance is connected. Please refresh to try loading activity again.": "Ejikọtala nguzozi obere akpa gị. Melite ka ị nwaa ibudata ọrụ ọzọ.",
    "Wallet is not connected yet": "Ejikọbeghị obere akpa ahụ",
    "Secure wallet service is temporarily unavailable.": "Ọrụ obere akpa echekwara adịghị nwa oge.",
    "Wallet details could not be loaded. Please try again.": "Enweghị ike ibudata nkọwa obere akpa. Biko nwaa ọzọ.",
    "Enter a valid 11-digit Nigerian number and an amount from ₦100 to ₦5,000.": "Tinye nọmba Naịjirịa ziri ezi nwere mkpụrụ ọnụọgụ 11 na ego sitere na ₦100 ruo ₦5,000.",
    "Airtime price and network readiness could not be verified. No wallet funds were used.": "Enweghị ike ikwenye ọnụahịa airtime na njikere netwọkụ. Ejighị ego obere akpa.",
    "Processing your airtime request securely. Please do not close this page.": "A na-ahazi arịrịọ airtime gị n'ụzọ echekwara. Biko emechila ibe a.",
    "Your airtime purchase was successful.": "Ịzụta airtime gị gara nke ọma.",
    "The airtime request was not completed. Your wallet reservation was released.": "Emechaghị arịrịọ airtime ahụ. Ewepụtala ego e debere n'obere akpa gị.",
    "Your data purchase was successful.": "Ịzụta data gị gara nke ọma.",
    "The data purchase was not completed. Your wallet reservation was released.": "Emechaghị ịzụta data ahụ. Ewepụtala ego e debere n'obere akpa gị.",
    "Your data request is still being confirmed. Do not submit another purchase.": "A ka na-akwado arịrịọ data gị. Ezipụla ịzụta ọzọ.",
    "No current data bundles are available for this network.": "Enweghị ngwugwu data dị ugbu a maka netwọkụ a.",
    "Recipient phone number": "Nọmba ekwentị onye nnata",
    "Regular data": "Data nkịtị",
    "Price pending": "A ka na-eche ọnụahịa",
    "Not yet available": "Adịghị ugbu a",
    "Loading current MTN, Airtel, Glo and 9mobile data bundles. Prices use ARFTECH’s approved 5% data markup. Purchases open only when a network is verified and activated.": "A na-enweta ngwugwu data MTN, Airtel, Glo na 9mobile ugbu a. Ọnụahịa gụnyere mgbakwunye data 5% ARFTECH kwadoro. Ịzụta ga-emeghe naanị mgbe enyochara ma rụọ ọrụ netwọkụ.",
    "Profile details could not be loaded yet.": "Enweghị ike ibudata nkọwa profaịlụ ugbu a.",
    "Your profile has been saved.": "Echekwara profaịlụ gị.",
    "Profile could not be saved.": "Enweghị ike ichekwa profaịlụ.",
    "Customer identity could not be verified:": "Enweghị ike ikwenye njirimara onye ahịa:",
    "Checking whether you are already signed in.": "A na-enyocha ma ị banyelarị.",
    "We could not check your session just now. Please try again.": "Anyị enweghị ike ịlele nnọkọ gị ugbu a. Biko nwaa ọzọ.",
    "Your customer profile is ready.": "Profaịlụ onye ahịa gị adịla njikere.",
    "Your account is active. We’ll finish saving your profile when the secure service is available.": "Akaụntụ gị na-arụ ọrụ. Anyị ga-emecha chekwaa profaịlụ gị mgbe ọrụ echekwara dị.",
    "Enter your first name and surname. Other name is optional.": "Tinye aha mbụ na aha nna gị. Aha etiti abụghị iwu.",
    "Creating your ARFTECH customer account…": "A na-emepụta akaụntụ onye ahịa ARFTECH gị…",
    "Signing in…": "Na-abanye…",
    "Your account has been created. Opening your customer account…": "Emepụtala akaụntụ gị. A na-emepe akaụntụ onye ahịa gị…",
    "Signed in successfully.": "Ị banyela nke ọma.",
    "Enter your email address first.": "Biko buru ụzọ tinye adreesị ozi-e gị.",
    "If an account exists for that email, a password-reset code will be sent.": "Ọ bụrụ na akaụntụ dị maka adreesị ozi-e ahụ, a ga-eziga koodu nrụgharị paswọọdụ.",
    "Enter the code and a new password of at least 8 characters.": "Tinye koodu ahụ na paswọọdụ ọhụrụ nwere opekata mpe mkpụrụedemede 8.",
    "Your password has been reset. Sign in with your new password.": "Emegharịrị paswọọdụ gị. Banye na paswọọdụ ọhụrụ gị.",
    "Connecting to Google…": "Na-ejikọ na Google…",
    "You have signed out.": "Ịpụla na akaụntụ gị.",
    "Refresh status": "Melite ọnọdụ",
    "Refresh activity": "Melite ọrụ"
  },
  "ar": {
    "Wallet funding could not be started.": "تعذّر بدء إضافة الأموال إلى المحفظة.",
    "That payment reference is not in the expected ARFTECH format.": "مرجع الدفع هذا لا يتوافق مع تنسيق ARFTECH المتوقع.",
    "Checking this payment directly with Paystack. No new payment is being initiated.": "جارٍ التحقق من هذا الدفع مباشرةً لدى Paystack. لم يتم بدء دفعة جديدة.",
    "We could not verify this payment. Please contact support before paying again.": "تعذّر التحقق من هذا الدفع. يُرجى التواصل مع الدعم قبل الدفع مرة أخرى.",
    "Refresh balance & activity": "تحديث الرصيد والنشاط",
    "Refreshing…": "جارٍ التحديث…",
    "Confirming your Paystack payment…": "جارٍ تأكيد دفعة Paystack…",
    "We could not confirm the payment yet. Your wallet will update after Paystack verification.": "تعذّر تأكيد الدفع حتى الآن. سيتم تحديث محفظتك بعد تحقق Paystack.",
    "No wallet transactions yet": "لا توجد معاملات في المحفظة حتى الآن",
    "Transaction history is temporarily unavailable": "سجل المعاملات غير متاح مؤقتاً",
    "Your wallet balance is connected. Please refresh to try loading activity again.": "رصيد محفظتك متصل. يُرجى التحديث لمحاولة تحميل النشاط مجدداً.",
    "Wallet is not connected yet": "المحفظة غير متصلة بعد",
    "Secure wallet service is temporarily unavailable.": "خدمة المحفظة الآمنة غير متاحة مؤقتاً.",
    "Wallet details could not be loaded. Please try again.": "تعذّر تحميل تفاصيل المحفظة. يُرجى المحاولة مرة أخرى.",
    "Enter a valid 11-digit Nigerian number and an amount from ₦100 to ₦5,000.": "أدخل رقم هاتف نيجيرياً صحيحاً مكوّناً من 11 رقماً ومبلغاً من ₦100 إلى ₦5,000.",
    "Airtime price and network readiness could not be verified. No wallet funds were used.": "تعذّر التحقق من سعر الرصيد وجاهزية الشبكة. لم يتم استخدام أموال المحفظة.",
    "Processing your airtime request securely. Please do not close this page.": "جارٍ معالجة طلب الرصيد بأمان. يُرجى عدم إغلاق هذه الصفحة.",
    "Your airtime purchase was successful.": "تم شراء الرصيد بنجاح.",
    "The airtime request was not completed. Your wallet reservation was released.": "لم يكتمل طلب الرصيد. تم تحرير المبلغ المحجوز في محفظتك.",
    "Your data purchase was successful.": "تم شراء البيانات بنجاح.",
    "The data purchase was not completed. Your wallet reservation was released.": "لم تكتمل عملية شراء البيانات. تم تحرير المبلغ المحجوز في محفظتك.",
    "Your data request is still being confirmed. Do not submit another purchase.": "لا يزال طلب البيانات قيد التأكيد. لا ترسل عملية شراء أخرى.",
    "No current data bundles are available for this network.": "لا توجد باقات بيانات متاحة حالياً لهذه الشبكة.",
    "Recipient phone number": "رقم هاتف المستلم",
    "Regular data": "البيانات العادية",
    "Price pending": "السعر قيد الانتظار",
    "Not yet available": "غير متاح بعد",
    "Loading current MTN, Airtel, Glo and 9mobile data bundles. Prices use ARFTECH’s approved 5% data markup. Purchases open only when a network is verified and activated.": "جارٍ تحميل باقات بيانات MTN وAirtel وGlo و9mobile. تشمل الأسعار هامش البيانات المعتمد بنسبة 5% من ARFTECH. لا تتاح عمليات الشراء إلا بعد التحقق من الشبكة وتفعيلها.",
    "Profile details could not be loaded yet.": "تعذّر تحميل بيانات الملف الشخصي حالياً.",
    "Your profile has been saved.": "تم حفظ ملفك الشخصي.",
    "Profile could not be saved.": "تعذّر حفظ الملف الشخصي.",
    "Customer identity could not be verified:": "تعذّر التحقق من هوية العميل:",
    "Checking whether you are already signed in.": "جارٍ التحقق مما إذا كنت قد سجلت الدخول بالفعل.",
    "We could not check your session just now. Please try again.": "تعذّر التحقق من جلستك حالياً. يُرجى المحاولة مرة أخرى.",
    "Your customer profile is ready.": "ملف العميل الشخصي جاهز.",
    "Your account is active. We’ll finish saving your profile when the secure service is available.": "حسابك نشط. سنكمل حفظ ملفك الشخصي عند توفر الخدمة الآمنة.",
    "Enter your first name and surname. Other name is optional.": "أدخل اسمك الأول واسم العائلة. الاسم الأوسط اختياري.",
    "Creating your ARFTECH customer account…": "جارٍ إنشاء حساب عميل ARFTECH…",
    "Signing in…": "جارٍ تسجيل الدخول…",
    "Your account has been created. Opening your customer account…": "تم إنشاء حسابك. جارٍ فتح حساب العميل…",
    "Signed in successfully.": "تم تسجيل الدخول بنجاح.",
    "Enter your email address first.": "أدخل عنوان بريدك الإلكتروني أولاً.",
    "If an account exists for that email, a password-reset code will be sent.": "إذا وُجد حساب لهذا البريد الإلكتروني، فسيتم إرسال رمز إعادة تعيين كلمة المرور.",
    "Enter the code and a new password of at least 8 characters.": "أدخل الرمز وكلمة مرور جديدة لا تقل عن 8 أحرف.",
    "Your password has been reset. Sign in with your new password.": "تمت إعادة تعيين كلمة المرور. سجّل الدخول باستخدام كلمة المرور الجديدة.",
    "Connecting to Google…": "جارٍ الاتصال بـ Google…",
    "You have signed out.": "لقد سجلت الخروج.",
    "Refresh status": "تحديث الحالة",
    "Refresh activity": "تحديث النشاط"
  }
};
  const liveRuntimeTerms = {
    fr: {
      "Something went wrong. Please try again.":"Une erreur s’est produite. Veuillez réessayer.",
      "You're all caught up. New company updates will appear here.":"Vous êtes à jour. Les nouvelles actualités de l’entreprise apparaîtront ici.",
      "Contact Customer Support on WhatsApp":"Contacter le service client sur WhatsApp",
      "Close notifications":"Fermer les notifications",
      "Open notifications":"Ouvrir les notifications",
      "ARFTECH notification invitation":"Invitation aux notifications ARFTECH",
      "Enabling…":"Activation…",
      "We couldn't save your notification choice. Please try again.":"Nous n’avons pas pu enregistrer votre choix de notification. Veuillez réessayer.",
      "Live modification options not confirmed for this account.":"Les options de modification en direct ne sont pas confirmées pour ce compte.",
      "Consent preview confirmed for this screen only. It has not been submitted or stored. Identity submission, provider processing and wallet deductions are still disabled; no identity details were collected and no charge was made.":"Aperçu du consentement confirmé pour cet écran uniquement. Il n’a pas été envoyé ni enregistré. L’envoi d’identité, le traitement par le fournisseur et les débits du portefeuille restent désactivés ; aucune donnée d’identité n’a été collectée et aucun débit n’a été effectué.",
      "Preview confirmed — activation disabled":"Aperçu confirmé — activation désactivée",
      "Copy is unavailable here. Use your phone's Share option.":"La copie n’est pas disponible ici. Utilisez l’option de partage de votre téléphone.",
      "Link copied. Paste it into your TikTok post or bio.":"Lien copié. Collez-le dans votre publication ou votre bio TikTok.",
      "Copy the product link and paste it into TikTok.":"Copiez le lien du produit et collez-le dans TikTok."
    },
    ha: {
      "Something went wrong. Please try again.":"Wani abu ya samu matsala. Da fatan za a sake gwadawa.",
      "You're all caught up. New company updates will appear here.":"Kun gama duba duk sabbin sanarwa. Sabbin bayanan kamfani za su bayyana a nan.",
      "Contact Customer Support on WhatsApp":"Tuntuɓi tallafin abokan ciniki a WhatsApp",
      "Close notifications":"Rufe sanarwa",
      "Open notifications":"Buɗe sanarwa",
      "ARFTECH notification invitation":"Gayyatar sanarwar ARFTECH",
      "Enabling…":"Ana kunnawa…",
      "We couldn't save your notification choice. Please try again.":"Ba a iya adana zaɓin sanarwarku ba. Da fatan za a sake gwadawa.",
      "Live modification options not confirmed for this account.":"Ba a tabbatar da zaɓuɓɓukan gyara na wannan asusu ba.",
      "Consent preview confirmed for this screen only. It has not been submitted or stored. Identity submission, provider processing and wallet deductions are still disabled; no identity details were collected and no charge was made.":"An tabbatar da samfotin amincewa don wannan allo kawai. Ba a aika ko adana shi ba. Aika bayanan shaida, sarrafa mai bayar da sabis da cire kuɗi daga walat har yanzu a kashe suke; ba a tattara bayanan shaida kuma ba a cire kuɗi ba.",
      "Preview confirmed — activation disabled":"An tabbatar da samfoti — kunnawa a kashe yake",
      "Copy is unavailable here. Use your phone's Share option.":"Ba a samun kwafi a nan. Yi amfani da zaɓin raba bayanai na wayarka.",
      "Link copied. Paste it into your TikTok post or bio.":"An kwafi hanyar haɗin. Manna ta a saƙon TikTok ko bayanin martabarka.",
      "Copy the product link and paste it into TikTok.":"Kwafi hanyar haɗin samfurin sannan ka manna ta a TikTok."
    },
    yo: {
      "Something went wrong. Please try again.":"Ohun kan ti bàjẹ́. Jọ̀wọ́ tún gbìyànjú.",
      "You're all caught up. New company updates will appear here.":"O ti ka gbogbo ìfitónilétí. Àwọn ìròyìn tuntun ilé-iṣẹ́ yóò hàn níbí.",
      "Contact Customer Support on WhatsApp":"Kàn sí Ẹ̀ka Ìrànlọ́wọ́ Oníbàárà lórí WhatsApp",
      "Close notifications":"Pa àwọn ìfitónilétí dé",
      "Open notifications":"Ṣí àwọn ìfitónilétí",
      "ARFTECH notification invitation":"Ìpè sí àwọn ìfitónilétí ARFTECH",
      "Enabling…":"Ń ṣiṣẹ́…",
      "We couldn't save your notification choice. Please try again.":"A kò lè fi àṣàyàn ìfitónilétí rẹ pamọ́. Jọ̀wọ́ tún gbìyànjú.",
      "Live modification options not confirmed for this account.":"A kò tíì fìdí àwọn àṣàyàn àtúnṣe fún àkọọ́lẹ̀ yìí múlẹ̀.",
      "Consent preview confirmed for this screen only. It has not been submitted or stored. Identity submission, provider processing and wallet deductions are still disabled; no identity details were collected and no charge was made.":"A ti fìdí àyẹ̀wò ìfọwọ́sí múlẹ̀ fún ojú ìbòjú yìí nìkan. A kò fi ránṣẹ́ tàbí pamọ́. Fífi ìdánimọ̀ ránṣẹ́, ìṣiṣẹ́ olùpèsè àti yíyọ owó kúrò nínú àpamọ́ ṣì wà ní pípa; a kò gba ìwífún ìdánimọ̀ kankan, a kò sì yọ owó kankan.",
      "Preview confirmed — activation disabled":"A ti fìdí àyẹ̀wò múlẹ̀ — iṣẹ́ ṣì wà ní pípa",
      "Copy is unavailable here. Use your phone's Share option.":"Kíkọ̀pì kò sí níbí. Lo àṣàyàn Pín lórí fóònù rẹ.",
      "Link copied. Paste it into your TikTok post or bio.":"A ti kọ̀pì ọ̀nà asopọ̀. Lẹ̀ mọ́ ọn sínú ìtẹ̀jáde tàbí ìtàn ìdánimọ̀ TikTok rẹ.",
      "Copy the product link and paste it into TikTok.":"Kọ̀pì ọ̀nà asopọ̀ ọjà náà kí o sì lẹ̀ mọ́ ọn sínú TikTok."
    },
    ig: {
      "Something went wrong. Please try again.":"Ihe adịghị mma. Biko nwaa ọzọ.",
      "You're all caught up. New company updates will appear here.":"Ị gụọla ọkwa niile. Ozi ọhụrụ ụlọ ọrụ ga-apụta ebe a.",
      "Contact Customer Support on WhatsApp":"Kpọtụrụ Nkwado Ndị Ahịa na WhatsApp",
      "Close notifications":"Mechie ọkwa",
      "Open notifications":"Mepee ọkwa",
      "ARFTECH notification invitation":"Ọkpụkpọ ọkwa ARFTECH",
      "Enabling…":"A na-eme ka ọ rụọ ọrụ…",
      "We couldn't save your notification choice. Please try again.":"Anyị enweghị ike ịchekwa nhọrọ ọkwa gị. Biko nwaa ọzọ.",
      "Live modification options not confirmed for this account.":"Ekwenyebeghị nhọrọ mgbanwe maka akaụntụ a.",
      "Consent preview confirmed for this screen only. It has not been submitted or stored. Identity submission, provider processing and wallet deductions are still disabled; no identity details were collected and no charge was made.":"Ekwenyela nlele nkwenye maka ihuenyo a naanị. Ezigaghị ya ma ọ bụ chekwaa ya. Izipu njirimara, nhazi onye na-enye ọrụ na iwepụ ego na obere akpa ka mechiri; anakọtaghị nkọwa njirimara, ewepụghịkwa ego.",
      "Preview confirmed — activation disabled":"Ekwenyela nlele — ọrụ ka mechiri",
      "Copy is unavailable here. Use your phone's Share option.":"Ịkpọpụtaghachi adịghị ebe a. Jiri nhọrọ Kekọrịta nke ekwentị gị.",
      "Link copied. Paste it into your TikTok post or bio.":"Eṅomila njikọ ahụ. Tapawa ya n'ime post ma ọ bụ bio TikTok gị.",
      "Copy the product link and paste it into TikTok.":"Detuo njikọ ngwaahịa ahụ ma tapawa ya na TikTok."
    },
    ar: {
      "Something went wrong. Please try again.":"حدث خطأ ما. يُرجى المحاولة مرة أخرى.",
      "You're all caught up. New company updates will appear here.":"لقد اطلعت على جميع التحديثات. ستظهر أخبار الشركة الجديدة هنا.",
      "Contact Customer Support on WhatsApp":"تواصل مع دعم العملاء عبر واتساب",
      "Close notifications":"إغلاق الإشعارات",
      "Open notifications":"فتح الإشعارات",
      "ARFTECH notification invitation":"دعوة إشعارات ARFTECH",
      "Enabling…":"جارٍ التفعيل…",
      "We couldn't save your notification choice. Please try again.":"تعذر حفظ اختيار الإشعارات. يُرجى المحاولة مرة أخرى.",
      "Live modification options not confirmed for this account.":"لم يتم تأكيد خيارات التعديل المباشر لهذا الحساب.",
      "Consent preview confirmed for this screen only. It has not been submitted or stored. Identity submission, provider processing and wallet deductions are still disabled; no identity details were collected and no charge was made.":"تم تأكيد معاينة الموافقة لهذه الشاشة فقط. لم يتم إرسالها أو حفظها. لا يزال إرسال الهوية ومعالجة المزوّد والخصم من المحفظة معطلاً؛ لم يتم جمع أي بيانات هوية ولم يتم خصم أي مبلغ.",
      "Preview confirmed — activation disabled":"تم تأكيد المعاينة — التفعيل معطل",
      "Copy is unavailable here. Use your phone's Share option.":"النسخ غير متاح هنا. استخدم خيار المشاركة في هاتفك.",
      "Link copied. Paste it into your TikTok post or bio.":"تم نسخ الرابط. الصقه في منشورك أو نبذتك على TikTok.",
      "Copy the product link and paste it into TikTok.":"انسخ رابط المنتج والصقه في TikTok."
    }
  };
  const storeRuntimeTerms = {
    fr: {
      "Share this product":"Partager ce produit","Send its own product page, photo preview and order options.":"Envoyez sa propre page produit, son aperçu photo et ses options de commande.","Share to TikTok":"Partager sur TikTok","Copy product link":"Copier le lien du produit","Share this product":"Partager ce produit","Tell us what you need. Our team will follow up with the relevant details.":"Indiquez-nous ce dont vous avez besoin. Notre équipe vous répondra avec les informations utiles.","Product media viewer":"Visionneuse des médias du produit","Full product details":"Détails complets du produit","Our catalogue is being updated.":"Notre catalogue est en cours de mise à jour.","There are no published products in this category yet.":"Aucun produit n'est encore publié dans cette catégorie.","Order now":"Commander maintenant","Price on request":"Prix sur demande","This demonstration video could not be loaded.":"Cette vidéo de démonstration n'a pas pu être chargée.","Add to basket":"Ajouter au panier","Currently unavailable":"Actuellement indisponible","Regular data":"Données standard","Save changes":"Enregistrer les modifications","Checking current provider pricing…":"Vérification des tarifs actuels du fournisseur…","Close dialog":"Fermer la fenêtre","Quick purchase actions":"Actions d'achat rapide","Stay in the loop":"Restez informé","Allow notifications":"Autoriser les notifications","Not now":"Pas maintenant"
    },
    ha: {
      "Share this product":"Raba wannan kaya","Send its own product page, photo preview and order options.":"Aika shafin kayan, hoton samfoti da zaɓuɓɓukan oda.","Share to TikTok":"Raba zuwa TikTok","Copy product link":"Kwafi mahadar kaya","Tell us what you need. Our team will follow up with the relevant details.":"Faɗa mana abin da kake buƙata. Ƙungiyarmu za ta tuntuɓe ka da bayanai masu dacewa.","Product media viewer":"Mai duba hotuna da bidiyon kaya","Full product details":"Cikakkun bayanan kaya","Our catalogue is being updated.":"Ana sabunta kundin kayayyakinmu.","There are no published products in this category yet.":"Babu kayan da aka wallafa a wannan rukuni tukuna.","Order now":"Yi oda yanzu","Price on request":"Farashi bisa tambaya","This demonstration video could not be loaded.":"An kasa loda wannan bidiyon bayani.","Add to basket":"Ƙara cikin kwando","Currently unavailable":"Babu shi a yanzu","Regular data":"Data na yau da kullum","Save changes":"Ajiye canje-canje","Checking current provider pricing…":"Ana duba farashin mai samarwa na yanzu…","Close dialog":"Rufe taga","Quick purchase actions":"Ayyukan saye cikin sauri","Stay in the loop":"Kasance cikin sani","Allow notifications":"Ba da izinin sanarwa","Not now":"Ba yanzu ba"
    },
    yo: {
      "Share this product":"Pín ọjà yìí","Send its own product page, photo preview and order options.":"Fi ojú ìwé ọjà rẹ̀, àwòrán àyẹ̀wò àti àwọn àṣàyàn àṣẹ ránṣẹ́.","Share to TikTok":"Pín sí TikTok","Copy product link":"Daakọ ọ̀nà asopọ̀ ọjà","Tell us what you need. Our team will follow up with the relevant details.":"Sọ ohun tí o nílò fún wa. Ẹgbẹ́ wa yóò tún kàn sí ọ pẹ̀lú àlàyé tó yẹ.","Product media viewer":"Olùwò àwòrán àti fídíò ọjà","Full product details":"Àlàyé ọjà ní kíkún","Our catalogue is being updated.":"A ń ṣe àtúnṣe àkójọ ọjà wa.","There are no published products in this category yet.":"Kò sí ọjà tí a tẹ̀ jáde nínú ẹ̀ka yìí síbẹ̀.","Order now":"Paṣẹ nísinsìnyí","Price on request":"Iye owó nígbà ìbéèrè","This demonstration video could not be loaded.":"A kò lè ṣí fídíò ìfihàn yìí.","Add to basket":"Fi kún àpò","Currently unavailable":"Kò sí ní báyìí","Regular data":"Dátà déédé","Save changes":"Fi àwọn àyípadà pamọ́","Checking current provider pricing…":"A ń ṣàyẹ̀wò iye owó olùpèsè lọ́wọ́lọ́wọ́…","Close dialog":"Pa fèrèsé náà","Quick purchase actions":"Àwọn ìgbésẹ̀ ríra kíákíá","Stay in the loop":"Máa mọ̀ nípa àwọn ìròyìn","Allow notifications":"Gba àwọn ìfitónilétí láàyè","Not now":"Kì í ṣe báyìí"
    },
    ig: {
      "Share this product":"Kekọrịta ngwaahịa a","Send its own product page, photo preview and order options.":"Zipụ ibe ngwaahịa ya, nlele foto na nhọrọ iwu.","Share to TikTok":"Kekọrịta na TikTok","Copy product link":"Detuo njikọ ngwaahịa","Tell us what you need. Our team will follow up with the relevant details.":"Gwa anyị ihe ịchọrọ. Ndị otu anyị ga-akpọtụrụ gị na nkọwa kwesịrị ekwesị.","Product media viewer":"Ihe nlele foto na vidiyo ngwaahịa","Full product details":"Nkọwa ngwaahịa zuru ezu","Our catalogue is being updated.":"A na-emelite katalọgụ anyị.","There are no published products in this category yet.":"Enweghị ngwaahịa e bipụtara n'ụdị a ugbu a.","Order now":"Nye iwu ugbu a","Price on request":"Ọnụahịa mgbe a rịọrọ","This demonstration video could not be loaded.":"Enweghị ike ibunye vidiyo ngosi a.","Add to basket":"Tinye na nkata","Currently unavailable":"Ọ dịghị ugbu a","Regular data":"Data nkịtị","Save changes":"Chekwa mgbanwe","Checking current provider pricing…":"A na-enyocha ọnụahịa onye na-eweta ọrụ ugbu a…","Close dialog":"Mechie windo","Quick purchase actions":"Omume ịzụta ngwa ngwa","Stay in the loop":"Nọgide na-enweta ozi","Allow notifications":"Kwe ka ọkwa bata","Not now":"Ọ bụghị ugbu a"
    },
    ar: {
      "Share this product":"مشاركة هذا المنتج","Send its own product page, photo preview and order options.":"أرسل صفحة المنتج ومعاينة الصور وخيارات الطلب الخاصة به.","Share to TikTok":"المشاركة على TikTok","Copy product link":"نسخ رابط المنتج","Tell us what you need. Our team will follow up with the relevant details.":"أخبرنا بما تحتاج إليه. سيتابع فريقنا طلبك بالتفاصيل المناسبة.","Product media viewer":"عارض وسائط المنتج","Full product details":"تفاصيل المنتج كاملة","Our catalogue is being updated.":"يجري تحديث كتالوجنا.","There are no published products in this category yet.":"لا توجد منتجات منشورة في هذه الفئة حتى الآن.","Order now":"اطلب الآن","Price on request":"السعر عند الطلب","This demonstration video could not be loaded.":"تعذر تحميل الفيديو التوضيحي.","Add to basket":"أضف إلى السلة","Currently unavailable":"غير متاح حاليًا","Regular data":"بيانات عادية","Save changes":"حفظ التغييرات","Checking current provider pricing…":"جارٍ التحقق من أسعار المزوّد الحالية…","Close dialog":"إغلاق النافذة","Quick purchase actions":"إجراءات الشراء السريع","Stay in the loop":"ابقَ على اطلاع","Allow notifications":"السماح بالإشعارات","Not now":"ليس الآن"
    }
  };
  for (const [language, terms] of Object.entries(storeRuntimeTerms)) Object.assign(translations[language], terms);

  for (const [language, terms] of Object.entries(liveRuntimeTerms)) Object.assign(translations[language], terms);

  for (const [language, terms] of Object.entries(accountFinancialTerms)) Object.assign(translations[language], terms);

  const originalText = new WeakMap();
  const lastAppliedText = new WeakMap();
  const lastAppliedAttributes = new WeakMap();
  const originalAttributes = new WeakMap();
  const translateRoot = root => {
    const language = preferences.language;
    const dictionary = translations[language] || {};
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement?.closest("script,style,noscript,#arftech-preferences,[contenteditable=true]")) continue;
      if (!originalText.has(node)) originalText.set(node, node.nodeValue);
      else if (lastAppliedText.has(node) && node.nodeValue !== lastAppliedText.get(node)) {
        // The application changed this node after our last translation.
        originalText.set(node, node.nodeValue);
      }
      const original = originalText.get(node);
      const match = original.match(/^(\s*)([\s\S]*?)(\s*)$/);
      const phrase = match?.[2] || "";
      const translated = dictionary[phrase] ? match[1] + dictionary[phrase] + match[3] : original;
      if (node.nodeValue !== translated) node.nodeValue = translated;
      lastAppliedText.set(node, translated);
    }
    const valueElements = root.nodeType === Node.ELEMENT_NODE
      ? [root, ...(root.querySelectorAll ? root.querySelectorAll('input[type="button"],input[type="submit"],input[type="reset"],button') : [])]
      : (root.querySelectorAll ? [...root.querySelectorAll('input[type="button"],input[type="submit"],input[type="reset"],button')] : []);
    for (const el of valueElements) {
      if (!("value" in el) || !["button","submit","reset"].includes((el.type || "").toLowerCase())) continue;
      let saved = originalAttributes.get(el);
      if (!saved) { saved = {}; originalAttributes.set(el, saved); }
      let applied = lastAppliedAttributes.get(el);
      if (!applied) { applied = {}; lastAppliedAttributes.set(el, applied); }
      const current = el.value;
      if (!("value" in saved) || ("value" in applied && current !== applied.value)) saved.value = current;
      const translated = dictionary[saved.value] || saved.value;
      if (current !== translated) el.value = translated;
      applied.value = translated;
    }
    const attrs = ["placeholder", "aria-label", "title", "alt", "data-tooltip"];
    const elements = root.nodeType === Node.ELEMENT_NODE
      ? [root, ...(root.querySelectorAll ? root.querySelectorAll("*") : [])]
      : (root.querySelectorAll ? [...root.querySelectorAll("*")] : []);
    for (const el of elements) for (const attr of attrs) {
      if (!el.hasAttribute(attr)) continue;
      let saved = originalAttributes.get(el);
      if (!saved) { saved = {}; originalAttributes.set(el, saved); }
      let applied = lastAppliedAttributes.get(el);
      if (!applied) { applied = {}; lastAppliedAttributes.set(el, applied); }
      const current = el.getAttribute(attr);
      if (!(attr in saved) || (attr in applied && current !== applied[attr])) saved[attr] = current;
      const original = saved[attr];
      const translated = dictionary?.[original] || original;
      if (current !== translated) el.setAttribute(attr, translated);
      applied[attr] = translated;
    }
  };
  const refreshTranslations = () => {
    if (document.body) translateRoot(document.body);
  };
  const preferenceLabels = {
    en: { language:"Language", system:"System", light:"Light", dark:"Dark", themeAria:"Colour theme", languageAria:"Language" },
    fr: { language:"Langue", system:"Système", light:"Clair", dark:"Sombre", themeAria:"Thème de couleur", languageAria:"Langue" },
    ha: { language:"Harshe", system:"Tsarin waya", light:"Haske", dark:"Duhu", themeAria:"Jigon launi", languageAria:"Harshe" },
    yo: { language:"Èdè", system:"Ètò fóònù", light:"Fẹ́ẹ́rẹ́", dark:"Dúdú", themeAria:"Àwọ̀ ìfihàn", languageAria:"Èdè" },
    ig: { language:"Asụsụ", system:"Ntọala ekwentị", light:"Ìhè", dark:"Ọchịchịrị", themeAria:"Agba ngosi", languageAria:"Asụsụ" },
    ar: { language:"اللغة", system:"النظام", light:"فاتح", dark:"داكن", themeAria:"مظهر الألوان", languageAria:"اللغة" }
  };
  const applyPreferenceLabels = () => {
    const host = document.getElementById("arftech-preferences");
    if (!host) return;
    const labels = preferenceLabels[preferences.language] || preferenceLabels.en;
    const themeLink = host.querySelector("[data-theme-trigger]");
    if (themeLink) {
      themeLink.textContent = labels[preferences.theme];
      themeLink.setAttribute("aria-label", `${labels.themeAria}: ${labels[preferences.theme]}`);
      themeLink.setAttribute("title", labels.themeAria);
    }
    const languageLink = host.querySelector("[data-language-trigger]");
    if (languageLink) {
      languageLink.textContent = labels.language;
      languageLink.setAttribute("aria-label", labels.languageAria);
      languageLink.setAttribute("title", labels.languageAria);
    }
    host.querySelector("[data-theme-options]")?.querySelectorAll("[data-theme-option]").forEach(link => {
      const mode = link.dataset.themeOption;
      link.textContent = labels[mode];
      link.setAttribute("aria-checked", String(preferences.theme === mode));
    });
    host.querySelector("[data-language-options]")?.querySelectorAll("[data-language-option]").forEach(link => {
      const language = LANGUAGES.find(([code]) => code === link.dataset.languageOption);
      if (language) link.textContent = language[1];
      link.setAttribute("aria-checked", String(preferences.language === link.dataset.languageOption));
    });
    host.dir = preferences.language === "ar" ? "rtl" : "ltr";
  };

  const mount = () => {
    if (document.getElementById("arftech-preferences")) return;
    const host = document.createElement("nav");
    host.id = "arftech-preferences";
    host.className = "arftech-preferences";
    host.setAttribute("aria-label", "Display preferences");
    host.innerHTML = `
      <span class="arf-pref-control arf-pref-theme-control">
        <a href="#" data-theme-trigger aria-haspopup="true" aria-expanded="false">Light</a>
        <span class="arf-pref-menu" data-theme-options role="menu" aria-label="Colour theme">
          <a href="#" role="menuitemradio" aria-checked="false" data-theme-option="system">System</a>
          <a href="#" role="menuitemradio" aria-checked="false" data-theme-option="light">Light</a>
          <a href="#" role="menuitemradio" aria-checked="false" data-theme-option="dark">Dark</a>
        </span>
      </span>
      <span class="arf-pref-separator" aria-hidden="true">·</span>
      <span class="arf-pref-control arf-pref-language-control">
        <a href="#" data-language-trigger aria-haspopup="true" aria-expanded="false">Language</a>
        <span class="arf-pref-menu arf-pref-language-menu" data-language-options role="menu" aria-label="Language">
          ${LANGUAGES.map(([code, name]) => `<a href="#" role="menuitemradio" aria-checked="${preferences.language === code}" data-language-option="${code}">${name}</a>`).join("")}
        </span>
      </span>`;
    // Kept outside the page layout: these text links never take space from
    // navigation, content, checkout, wallet actions or the install prompt.
    document.body.append(host);
    applyPreferenceLabels();

    const closeMenus = except => {
      host.querySelectorAll(".arf-pref-control.is-open").forEach(control => {
        if (control !== except) {
          control.classList.remove("is-open");
          control.querySelector("[aria-haspopup]")?.setAttribute("aria-expanded", "false");
        }
      });
    };
    host.querySelectorAll("[data-theme-trigger], [data-language-trigger]").forEach(link => {
      link.addEventListener("click", event => {
        event.preventDefault();
        const control = link.closest(".arf-pref-control");
        const opening = !control.classList.contains("is-open");
        closeMenus(control);
        control.classList.toggle("is-open", opening);
        link.setAttribute("aria-expanded", String(opening));
      });
    });
    host.querySelectorAll("[data-theme-option]").forEach(link => {
      link.addEventListener("click", event => {
        event.preventDefault();
        preferences.theme = link.dataset.themeOption;
        save(); applyTheme(); applyPreferenceLabels(); closeMenus();
      });
    });
    host.querySelectorAll("[data-language-option]").forEach(link => {
      link.addEventListener("click", event => {
        event.preventDefault();
        preferences.language = link.dataset.languageOption;
        save(); applyLanguage(); closeMenus();
      });
    });
    document.addEventListener("click", event => {
      if (!host.contains(event.target)) closeMenus();
    });
    host.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        closeMenus();
        host.querySelector("[aria-haspopup][aria-expanded='true']")?.focus();
      }
    });
  };
  applyTheme();
  applyLanguage();
  const systemThemeQuery = window.matchMedia?.("(prefers-color-scheme: dark)");
  if (systemThemeQuery) {
    const syncSystemTheme = () => { if (preferences.theme === "system") applyTheme(); };
    if (typeof systemThemeQuery.addEventListener === "function") systemThemeQuery.addEventListener("change", syncSystemTheme);
    else if (typeof systemThemeQuery.addListener === "function") systemThemeQuery.addListener(syncSystemTheme);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
  const translationObserver = new MutationObserver(records => {
    if (preferences.language === "en") return;
    for (const record of records) {
      if (record.type === "characterData") translateRoot(record.target.parentElement);
      if (record.type === "attributes") translateRoot(record.target);
      for (const node of record.addedNodes || []) {
        if (node.nodeType === Node.ELEMENT_NODE) translateRoot(node);
        else if (node.nodeType === Node.TEXT_NODE) translateRoot(node.parentElement);
      }
    }
  });
  const observeTranslations = () => translationObserver.observe(document.body, {
    childList: true, characterData: true, attributes: true,
    attributeFilter: ["placeholder", "aria-label", "title", "alt", "data-tooltip"], subtree: true
  });
  if (document.body) observeTranslations();
  else document.addEventListener("DOMContentLoaded", observeTranslations, { once: true });
  window.ARFTECHPreferences = Object.freeze({
    get: () => ({ ...preferences }),
    set: (next) => {
      if (next.theme && ["system", "light", "dark"].includes(next.theme)) preferences.theme = next.theme;
      if (next.language && LANGUAGES.some(([code]) => code === next.language)) preferences.language = next.language;
      save(); applyTheme(); applyLanguage();
      const ui = document.getElementById("arftech-preferences");
      if (ui) applyPreferenceLabels();
    }
  });
})();
