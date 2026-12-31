import {minor as cartMinor,planCart} from './cart.mjs';
import qrcode from './vendor/qrcode.mjs';
import {extractPDF,suggestRows,parseInvoiceRows} from './invoice.mjs';
import {migrateLegacyVault,openDeviceVault,hasLegacyPending} from './drafts.mjs';
import {beginGoogle,consumeGoogle} from './oauth.mjs';
import {loadZXing,scanCandidates,scanWithDetails,normalizeDeviceSpecs,identityMatches,decodeFrame,nativeDetector} from './scanner.mjs';
import {applyPreferences,normalizePreferences} from './preferences.mjs';
// Development client; no production Firebase writes, service keys or financial calculations.
const URL_BASE='https://jeobjmenhpctigjpzbod.supabase.co';
const KEY='sb_publishable_5hnDYlJ-DyTMSHo0u6H25w_XoP1VoXP';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const S={saleCarts:new Map(),purchaseCarts:new Map(),lang:'fr',preferences:normalizePreferences(),profile:null,session:null,home:null,e:'',p:'',s:'',page:'Accueil',lot:'',data:new Map(),drafts:[],renderId:0,pages:new Map(),stockSearch:''};
const AR={"Confirmations à effectuer":"تأكيدات مطلوبة","Taux initial CAD → DZD (si connu)":"سعر الصرف الأولي CAD → DZD (إن كان معروفاً)","Transférer une mise de fonds DZD vers CAD":"تحويل مساهمة رأس المال من DZD إلى CAD","Sélectionne un apport DZD confirmé, puis les montants réellement envoyés et reçus. Tous les partenaires doivent confirmer. Aucun nouvel apport n’est créé.":"اختر مساهمة مؤكدة بالدينار ثم المبالغ المرسلة والمستلمة فعلياً. يجب موافقة جميع الشركاء. لا تنشأ مساهمة جديدة.","Mise de fonds DZD":"مساهمة بالدينار","non convertis":"غير محولة","Caisse CAD destination":"صندوق الاستلام بالدولار الكندي","Montant réellement envoyé (DZD)":"المبلغ المرسل فعلياً (DZD)","Montant réellement reçu (CAD)":"المبلغ المستلم فعلياً (CAD)","Taux réel DZD/CAD":"سعر الصرف الفعلي DZD/CAD","Un apport DZD confirmé non converti et une caisse CAD sont nécessaires.":"يلزم توفر مساهمة مؤكدة غير محولة بالدينار وصندوق بالدولار الكندي.","Apport non converti":"المساهمة غير المحولة","CAD réellement reçus":"الدولارات الكندية المستلمة فعلياً","Taux réel moyen":"متوسط سعر الصرف الفعلي","Mise de fonds d’origine":"مساهمة رأس المال الأصلية","Capital converti (net)":"صافي رأس المال المحول","Taux initial CAD → DZD":"سعر الصرف الأولي CAD → DZD","Date du taux":"تاريخ سعر الصرف","Contre-valeur indicative":"القيمة المقابلة التقريبية","Taux des mises de fonds":"أسعار صرف المساهمات","Taux moyen de valorisation":"متوسط سعر التقييم","Taux à compléter":"أسعار الصرف الناقصة","Renseigner le taux":"إدخال سعر الصرف","Corriger le taux":"تصحيح سعر الصرف","Correction du taux":"تصحيح سعر الصرف","Ancien taux":"سعر الصرف السابق","Nouveau taux":"سعر الصرف الجديد","Marge provisoire sur les ventes":"الهامش المؤقت للمبيعات","Valeur estimée du stock restant":"القيمة التقديرية للمخزون المتبقي","Coût total estimé":"التكلفة الإجمالية التقديرية","Bénéfice récupéré":"الربح المسترد","Taux réel de récupération":"سعر الاسترداد الفعلي","Enregistrer une mise de fonds":"تسجيل مساهمة رأس المال","Apport en CAD : taux convenu obligatoire. Apport en DZD : taux facultatif avant le transfert réel vers le Canada.":"المساهمة بالدولار الكندي تتطلب سعر صرف متفقاً عليه. المساهمة بالدينار لا تتطلب سعراً قبل التحويل الفعلي إلى كندا.","Tous les propriétaires doivent confirmer. Les soldes et les résultats clôturés restent inchangés.":"يجب تأكيد جميع المالكين. تبقى الأرصدة والنتائج المغلقة دون تغيير.","Le taux est incomplet : renseigne les mises de fonds manquantes.":"سعر الصرف غير مكتمل: أدخل أسعار المساهمات الناقصة.","La valorisation est indicative ; une avance ou une clôture exige les transferts réels.":"التقييم تقديري؛ السلفة أو الإغلاق يتطلبان تحويلات فعلية.",'Marge provisoire':'الهامش المؤقت','Gestion du lot':'إدارة الشحنة',"Téléphones":"الهواتف","Non vendus":"غير مباعة","Voir le lot":"عرض الشحنة","Retour aux lots":"العودة إلى الشحنات","Non calculable":"غير قابل للحساب","Non enregistré":"غير مسجل","Non disponible":"غير متاح","Non vendu":"غير مباع","Progression des ventes":"تقدم المبيعات","Expéditeur":"المرسل","Destinataire":"المستلم","Créé le":"تاريخ الإنشاء","Situation financière":"الوضع المالي","Achat original":"الشراء الأصلي","Achat net":"صافي الشراء","Autres frais":"مصاريف أخرى","Coût total converti":"التكلفة الإجمالية المحولة","Bénéfice récupéré provisoire":"الربح المسترد المؤقت","Taux de change manquant":"سعر الصرف غير مسجل","Les coûts dans leur devise originale restent visibles. Le coût en DZD et le bénéfice ne peuvent pas être calculés sans un taux enregistré.":"تبقى التكاليف بعملتها الأصلية ظاهرة. لا يمكن حساب التكلفة بالدينار أو الربح دون سعر صرف مسجل.","Voir les changes":"عرض الصرف","Répartition par modèle":"التوزيع حسب الطراز","Répartition du bénéfice":"توزيع الأرباح","Retournés":"مرتجعة","Aucun lot.":"لا توجد شحنات.",'Supprimer le lot':'حذف الشحنة','Demander la suppression':'طلب حذف الشحنة','Suppression du lot':'حذف الشحنة','Suppression indisponible : des téléphones ont déjà été vendus, réservés ou modifiés.':'الحذف غير متاح: تم بيع أو حجز أو تعديل بعض الهواتف.','Suppression indisponible : ce lot est lié à une facture importée.':'الحذف غير متاح: الشحنة مرتبطة بفاتورة مستوردة.','Suppression indisponible : des opérations sont liées à ce lot.':'الحذف غير متاح: توجد عمليات مرتبطة بالشحنة.','Une confirmation liée à ce lot existe déjà.':'يوجد طلب تأكيد مرتبط بالشحنة.','Seul le propriétaire expéditeur peut supprimer un brouillon.':'يمكن للمالك المرسل فقط حذف المسودة.','Les lots clôturés ne peuvent pas être supprimés.':'لا يمكن حذف الشحنات المغلقة.','Suppression définitive du lot et de ses articles.':'حذف نهائي للشحنة وعناصرها.','Tous les propriétaires doivent confirmer la suppression.':'يجب أن يؤكد جميع المالكين الحذف.','Vérification de suppression indisponible.':'تعذر التحقق من إمكانية الحذف.','Le lot a été supprimé ou n’est plus accessible.':'تم حذف الشحنة أو لم تعد متاحة.','Confirmer la suppression définitive ?':'هل تؤكد الحذف النهائي؟','Envoyer une demande de suppression définitive ?':'هل تريد إرسال طلب حذف نهائي؟','Référence du lot':'مرجع الشحنة','Articles supprimés':'العناصر المحذوفة','Vente unitaire':'بيع فردي','Achat unitaire':'شراء فردي','Panier de vente':'سلة البيع','Achat par lot':'شراء دفعة','Ajouter au panier':'إضافة إلى السلة','Valider le panier':'تأكيد السلة','Valider les achats':'تأكيد المشتريات','Encaissement intégral':'دفع كامل','Nouvel encaissement':'دفعة جديدة','Échéance si crédit':'موعد استحقاق الدين','Prix total':'السعر الإجمالي','Prix commun':'سعر موحد','Coût total':'التكلفة الإجمالية','Panier vide':'السلة فارغة','Produits disponibles':'المنتجات المتاحة','Sans client — comptant uniquement':'بدون عميل — نقداً فقط','Ajouter les lignes vérifiées':'إضافة السطور المتحققة','Ajouter depuis une facture':'إضافة من فاتورة','Ajouter un article':'إضافة منتج','Scanner IMEI':'مسح IMEI','Retirer':'إزالة','Reste':'المتبقي','Fiches disponibles':'المنتجات المتاحة','Lots en transit':'الشحنات قيد النقل','Centre d’action':'مركز الإجراءات','Activité récente':'النشاط الأخير','Espaces de travail':'مساحات العمل','Page chargée uniquement':'الصفحة المحملة فقط','Enregistrer une vente':'تسجيل بيع','Acheter':'شراء','Historique achats':'سجل المشتريات','Nouvel achat':'شراء جديد','Importer une facture':'استيراد فاتورة','Ventes affichées':'المبيعات المعروضة','Ventes à crédit':'المبيعات الآجلة','Lots affichés':'الشحنات المعروضة','Caisses affichées':'الصناديق المعروضة','Références catalogue':'مراجع الكتالوج','Factures importées':'الفواتير المستوردة','Produits affichés':'المنتجات المعروضة','Nouveau lot':'شحنة جديدة','Nouvelle vente':'بيع جديد','Gérer équipe':'إدارة الفريق','Solde actuel':'الرصيد الحالي','Bienvenue':'مرحباً','Personnaliser':'تخصيص','Trésorerie':'السيولة','Actions rapides':'إجراءات سريعة','Facturé':'المبلغ المفوتر','Encaissé':'المبلغ المحصل','Inviter un partenaire':'دعوة شريك','Invitations envoyées':'الدعوات المرسلة','Générer le code':'إنشاء الرمز','Copier le code':'نسخ الرمز','Code copié':'تم نسخ الرمز','Code généré':'تم إنشاء الرمز','Invitation expirée':'انتهت صلاحية الدعوة','Invitation acceptée':'تم قبول الدعوة','Contrat déjà proposé':'تم اقتراح العقد','Créer un partenariat':'إنشاء شراكة','Créer une entreprise pour le partenariat':'إنشاء مؤسسة للشراكة','Invitations reçues':'الدعوات المستلمة','Rappels temporairement indisponibles. Actualise pour réessayer.':'التذكيرات غير متاحة مؤقتاً. حدّث الصفحة لإعادة المحاولة.','Vue complète':'العرض الكامل','Sous-sections':'الأقسام','Liste':'القائمة','Achat par lot':'شراء دفعة','Factures':'الفواتير','Fournisseurs':'الموردون','Nouvelle vente':'بيع جديد','Clients et paiements':'العملاء والمدفوعات','Réservations et reprises':'الحجوزات والاستبدال','Corrections':'التصحيحات','Suivi':'المتابعة','Nouveau lot':'شحنة جديدة','Stocks':'المخزون','Mouvements':'حركات المخزون','Incidents':'الحوادث','Comptes':'الحسابات','Capital et bénéfices':'رأس المال والأرباح','Change':'الصرف','Dépenses et dettes':'المصاريف والديون','Clôtures':'الإغلاقات','Équipe et droits':'الفريق والصلاحيات','Nouveau partenariat':'شراكة جديدة','Profil':'الملف الشخصي','Préférences':'التفضيلات','Autres':'أخرى','Aucun résultat':'لا توجد نتائج','Saisie manuelle':'إدخال يدوي','Scanner un produit':'مسح منتج','IMEI ou série':'IMEI أو الرقم التسلسلي','Caméra en cours de démarrage…':'جار تشغيل الكاميرا…','Place le code dans le cadre.':'ضع الرمز داخل الإطار.','Caméra indisponible. Utilise la saisie manuelle.':'الكاميرا غير متاحة. استخدم الإدخال اليدوي.','Scanner terminé.':'انتهى المسح.','Ventes facturées':'المبيعات المفوترة','Flux de caisse':'حركات الصندوق','Résultat par partie':'النتيجة حسب الطرف','Afficher le détail':'عرض التفاصيل','Fermer le menu':'إغلاق القائمة','Achats':'المشتريات','Outils':'الأدوات','Rapports':'التقارير','Personnaliser':'تخصيص','Favoris':'المفضلة','Ouvrir le partenariat':'فتح الشراكة','Fiche produit':'بطاقة المنتج','Vue individuelle':'عرض فردي','Vue groupée':'عرض مجمع','Tous les statuts':'كل الحالات','Page actuelle uniquement':'الصفحة الحالية فقط','Simulation':'محاكاة','Ventes du mois':'مبيعات الشهر','Encaissements du mois':'مقبوضات الشهر','Voir le rapport':'عرض التقرير','Activer les accès':'تفعيل الوصول','Choisir un espace':'اختيار مساحة','Résultat définitif':'النتيجة النهائية','Calculateur de change':'حاسبة الصرف','Contrôle IMEI local':'فحص IMEI محلي','Vérifier':'تحقق','Convertir':'تحويل','Acheter':'شراء','Fermer':'إغلاق','Afficher':'عرض','Masquer':'إخفاء','Rétablir':'استعادة','Accès requis':'الوصول مطلوب','Mois':'الشهر','Marge estimée':'الهامش التقديري','Commerce':'التجارة','Finance':'المالية','Administration':'الإدارة','Menu':'القائمة','Espace de travail':'مساحة العمل','Rechercher un menu':'البحث في القائمة','Actions rapides':'إجراءات سريعة','Vos espaces':'مساحاتك','Bienvenue':'مرحبًا','Situation du partenariat':'وضع الشراكة','Rappels':'التذكيرات','Confirmations en attente':'موافقات معلقة','Clients à échéance':'عملاء مستحقون','Fournisseurs à échéance':'موردون مستحقون','Trésorerie':'السيولة','Solde de caisse':'رصيد الصندوق','Aucun solde disponible':'لا يوجد رصيد متاح','Données de caisse indisponibles':'بيانات الصندوق غير متاحة','Voir le stock':'عرض المخزون','Enregistrer une vente':'تسجيل بيع','Suivre les lots':'متابعة الشحنات','Voir les caisses':'عرض الصناديق','Ouvrir':'فتح','Périmètre sélectionné':'النطاق المحدد','Rechercher':'بحث','Scanner':'مسح',
'Taux affecté au lot':'سعر الصرف المخصص للشحنة','Coût estimé au taux de réserve':'التكلفة المقدرة بسعر الاحتياطي','Récupération et clôture':'استرداد التكلفة والإغلاق','Coûts du lot':'تكاليف الشحنة','Transféré en CAD':'المبلغ المحول بالدولار الكندي','Recettes non affectées':'المقبوضات غير المخصصة','Coûts récupérés':'التكاليف مستردة','Coûts non récupérés':'التكاليف غير مستردة','Articles restants':'القطع المتبقية','Résultat provisoire':'النتيجة المؤقتة','Résultat définitif':'النتيجة النهائية','Clôture possible':'الإغلاق ممكن','Répartition du résultat':'توزيع النتيجة','Distribution non disponible tant que les droits financiers ne sont pas intégrés.':'التوزيع غير متاح حتى اكتمال نظام الحقوق المالية.','Stock restant':'مخزون متبقٍ','Créance non réglée':'دين غير مسدد','Financement non réglé':'تمويل غير مسدد','Acompte non réglé':'عربون غير مسدد','Taux du lot manquant':'سعر صرف الشحنة غير متاح','Récupération incomplète':'استرداد غير مكتمل','Opération en attente':'عملية تنتظر الموافقة','Lot non reçu':'الشحنة غير مستلمة','Devise non prise en charge':'عملة غير مدعومة','Vente non prise en charge':'بيع غير مدعوم','Affectation supérieure aux recettes':'التخصيص يتجاوز المقبوضات','Répartition contractuelle invalide':'توزيع العقد غير صالح',

'Taux initial indicatif':'سعر الصرف الأولي التقديري','Le taux initial est indicatif : aucun transfert de change n’a été inventé.':'سعر الصرف الأولي تقديري ولم يتم اختلاق أي تحويل للعملة.','Contrat importé : les deux parties doivent vérifier les parts de bénéfice, les pertes et les avances historiques avant de confirmer.':'العقد المرحل: يجب على الطرفين مراجعة حصص الأرباح والخسائر والسلف السابقة قبل الموافقة.','Sélectionne ton entreprise liée à ce partenariat pour approuver.':'اختر مؤسستك المرتبطة بهذه الشراكة للموافقة.','V2 — migration':'الإصدار الثاني — ترحيل البيانات','Code de migration ou invitation':'رمز الترحيل أو الدعوة','Connexion':'تسجيل الدخول','Courriel':'البريد الإلكتروني','Mot de passe':'كلمة المرور','Se connecter':'دخول','Créer un compte test':'إنشاء حساب اختبار','Déconnexion':'خروج',
'Accueil':'الرئيسية','Entreprises':'المؤسسات','Partenariats':'الشراكات','Lots':'الشحنات','Stock':'المخزون','Ventes':'المبيعات','Caisses':'الصناديق','Confirmations':'الموافقات','Historique':'السجل','Réglages':'الإعدادات',
'Entreprise':'المؤسسة','Magasin':'المتجر','Partenariat':'الشراكة','Stock personnel':'مخزون شخصي','Choisir':'اختر','Actualiser':'تحديث','Aucune donnée':'لا توجد بيانات','Nom':'الاسم','Pays':'البلد','Créer':'إنشاء','Ajouter':'إضافة','Inviter':'دعوة','Code':'الرمز','Accepter':'قبول','Équipe':'الفريق','Permission':'الصلاحية','Révoquer':'إلغاء الوصول',
'Invitations':'الدعوات','Contrats':'العقود','Parties':'الأطراف','Bénéfices %':'الأرباح %','Pertes %':'الخسائر %','Confirmations requises':'الموافقات المطلوبة','Proposer':'اقتراح','Approuver':'موافقة','Refuser':'رفض','Motif':'السبب','Devise':'العملة','Destination':'الوجهة','Référence':'المرجع','Statut':'الحالة','Lot':'الشحنة','Produit':'المنتج','Catégorie':'الفئة','Quantité':'الكمية','Suivi':'التتبع','Numéro de série':'الرقم التسلسلي','IMEI':'IMEI','Montant':'المبلغ','Achat':'الشراء','Transport':'النقل','Coût':'التكلفة','Coût actuel DZD':'التكلفة الحالية دج','Bénéfice clôturé':'الربح النهائي','Expédier':'إرسال','Réceptionner':'استلام','Réception complète':'استلام كامل','Réception sélectionnée':'استلام المحدد','Clôturer le lot':'إغلاق الشحنة','Financement':'التمويل','Caisse':'الصندوق','Source':'المصدر','Commun':'مشترك','Capital':'رأس المال','Avance':'سلفة','Réparation':'إصلاح','Perte':'خسارة','Incident':'حادث','Note':'ملاحظة','Client':'العميل','Coordonnées':'بيانات الاتصال','Prix de vente':'سعر البيع','Encaissé':'المبلغ المقبوض','Dette':'الدين','Échéance':'الاستحقاق','Garantie':'الضمان','Enregistrer la vente':'تسجيل البيع','Paiement':'دفع','Annulation':'إلغاء','Réservation':'حجز','Date expiration':'تاريخ الانتهاء','Annuler réservation':'إلغاء الحجز','Vendre':'بيع','Taux moyen':'متوسط الصرف','Solde':'الرصيد','Apport':'مساهمة','Retrait capital':'سحب رأس المال','Retrait bénéfices':'سحب الأرباح','Remboursement avance':'رد السلفة','Dépense':'مصروف','Transfert CAD/DZD':'تحويل CAD/DZD','Destination du transfert':'وجهة التحويل','Récupération coût':'استرداد التكلفة','Bénéfices':'الأرباح','Autre':'أخرى','Demander confirmation':'طلب الموافقة','Opération':'العملية','Date':'التاريخ','Résultat':'النتيجة','Imprimer reçu':'طباعة وصل','Plus':'المزيد','Fermer':'إغلاق','En ligne':'متصل','Hors ligne':'غير متصل','Synchroniser':'مزامنة','Brouillons':'مسودات','Transfert':'تحويل','Modifier les permissions':'تعديل الصلاحيات','Choisir un lot':'اختر شحنة','Ajouter un produit':'إضافة منتج','Montant CAD':'المبلغ CAD','Montant DZD':'المبلغ DZD','Caisse source':'الصندوق المصدر','Caisse destination':'الصندوق الوجهة','Remise en stock':'إعادة للمخزون','Saisie manuelle':'إدخال يدوي','Tout sélectionner':'تحديد الكل'
};
Object.assign(AR,{'Mises de fonds':'المساهمات في رأس المال','Nouvelle mise de fonds':'مساهمة جديدة','Mise de fonds versée':'رأس المال المدفوع','Apport marchandises':'مساهمة بالبضائع','Bénéfices réinvestis':'الأرباح المعاد استثمارها','Capital retiré':'رأس المال المسحوب','Capital restant (hors retraits réservés)':'رأس المال المتبقي بعد السحوبات المحجوزة','Avances à rembourser':'السلف المستحقة للسداد','Droit net sur bénéfices / pertes':'صافي الأرباح والخسائر المستحق','Partenariats actifs':'الشراكات النشطة','Changer de partenariat':'تغيير الشراكة','Ouvrir côté':'الدخول باسم','Espace actuel':'المساحة الحالية','Partie concernée':'الطرف المعني','Nature du mouvement':'نوع الحركة','Caisse qui reçoit / paie':'الصندوق المستلم أو الدافع','Tu agis pour cette partie':'تعمل باسم هذا الطرف','Autre partie du contrat':'الطرف الآخر في العقد','Titulaire':'المالك'});
Object.assign(AR,{'Vue d’ensemble':'نظرة عامة','Mes partenariats':'شراكاتي','Contrat actif':'العقد الساري','Contrat à confirmer':'عقد بانتظار التأكيد','Historique des contrats':'سجل العقود','Confirmations du partenariat':'تأكيدات الشراكة','Conditions commerciales':'الشروط التجارية','Confirmations financières requises':'التأكيدات المالية المطلوبة','Contrat des lots':'عقد الشحنات','Fiches de stock':'بطاقات المخزون','Ventes encaissées':'المبيعات المحصلة','Créances clients':'مستحقات العملاء','Nouveau contrat à confirmer':'عقد جديد للتأكيد','Tu agis pour':'تعمل باسم','Seul le propriétaire du magasin peut inviter un partenaire.':'مالك المتجر فقط يمكنه دعوة شريك.','Les bénéfices et les pertes doivent chacun totaliser 100 %.':'يجب أن يبلغ مجموع نسب الأرباح والخسائر 100٪ لكل منهما.','Une autre personne propriétaire doit confirmer pour cette partie.':'يجب أن يؤكد مالك آخر نيابة عن هذا الطرف.','Aucune condition supplémentaire enregistrée.':'لم تسجل شروط إضافية.','Ancienne version':'نسخة سابقة','Aucune ancienne version.':'لا توجد نسخ سابقة.','Proposer une modification':'اقتراح تعديل','Proposer le premier contrat':'اقتراح العقد الأول','Opérations financières en attente':'العمليات المالية المعلقة','Contrat en attente':'عقد معلق','Historique des opérations':'سجل العمليات','Voir le contrat':'عرض العقد','Voir les confirmations':'عرض التأكيدات','Confirmer le contrat':'تأكيد العقد','Les finances communes deviennent disponibles après activation du contrat.':'تتاح الشؤون المالية المشتركة بعد تفعيل العقد.'});
const t=x=>S.lang==='ar'?(AR[x]??x):x;
const fmt=(v,cur='')=>v==null?'—':new Intl.NumberFormat(S.lang==='ar'?'ar-DZ':'fr-CA',{maximumFractionDigits:2,minimumFractionDigits:2}).format(Number(v)/100)+(cur?' '+cur:'');
const date=v=>v?new Date(v).toLocaleString(S.lang==='ar'?'ar-DZ':'fr-CA'):'—';
const str=v=>v??'';
function amount(v){if(!/^\d+(?:[.,]\d{1,2})?$/.test(String(v)))throw Error('Montant invalide (maximum deux décimales).');const [a,b='']=String(v).replace(',','.').split('.');return (BigInt(a)*100n+BigInt((b+'00').slice(0,2))).toString();}
const option=(v,label)=>({v,label});
const deviceIdentity=x=>[x.imei,x.imei2].filter(Boolean).join(' / ')||x.serial||x.id;
const options=(arr,label='name')=>arr.map(x=>option(x.id,(x[label]??x.id)+(label==='name'&&(x.imei||x.serial)?' · '+deviceIdentity(x):'')));
const statusMap={draft:'Brouillon',active:'Actif',transit:'En transit',received:'Reçu',available:'Disponible',reserved:'Réservé',sold:'Vendu',incident:'Incident',closed:'Clôturé',pending:'En attente',applied:'Appliqué',rejected:'Refusé',returned:'Retourné'};
const status=v=>'<span class="tag '+(['active','received','available','applied','closed'].includes(v)?'good':['pending','transit','draft','reserved'].includes(v)?'wait':v==='rejected'||v==='incident'?'stop':'')+'">'+esc(t(statusMap[v]||v))+'</span>';
const flowLabels={capital:'Apport',capital_rate_correct:'Correction du taux',advance:'Avance',withdraw_capital:'Retrait capital',withdraw_profit:'Retrait bénéfices',advance_repay:'Remboursement avance',expense:'Dépense',fx:'Transfert CAD/DZD',fund_item:'Financement',close_lot:'Clôturer le lot',delete_lot:'Suppression du lot',cancel_sale:'Annulation',resolve_incident:'Incident',goods_capital:'Apport marchandises',supplier_credit:'Dette fournisseur',supplier_payment:'Remboursement fournisseur',defer_withdrawal:'Retrait différé',deferred_pay:'Payer retrait différé',deferred_cancel:'Annuler retrait différé',reinvest_profit:'Réinvestir bénéfices',close_partnership:'Clôturer partenariat',deposit_refund:'Rembourser acompte',writeoff:'Créance irrécouvrable',profit_advance:'Avance sur bénéfice',profit_repay:'Régularisation avance bénéfice',transfer_out:'Transfert sortant de stock',transfer_in:'Transfert entrant de stock',supplier_resolve:'Retour fournisseur',supplier_refund:'Remboursement fournisseur reçu',correct_sale:'Correction de vente',general_expense:'Dépense générale',liquidation:'Liquidation finale',liquidation_payout:'Versement de liquidation',monthly_close:'Clôture mensuelle'};
const notify=(msg,error=false)=>{let n=$('notice');n.textContent=msg;n.hidden=false;n.className=error?'error':'';clearTimeout(notify.timer);notify.timer=setTimeout(()=>n.hidden=true,9000)};
function connection(){ $('connection').textContent=t(navigator.onLine?'En ligne':'Hors ligne'); }
window.addEventListener('online',()=>{connection();renderDrafts();});window.addEventListener('offline',connection);
async function fetchJson(path,body,token=null,method='POST'){
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),20000);
 try{const res=await fetch(URL_BASE+path,{method,headers:{apikey:KEY,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(method==='GET'?{}:{body:JSON.stringify(body)}),signal:ctl.signal,cache:'no-store'});const data=await res.json().catch(()=>({}));if(!res.ok){let err=Error(data.message||data.msg||data.error_description||'Erreur '+res.status);err.status=res.status;throw err;}return data;}finally{clearTimeout(timer);}
}
async function unlockVault(password){
 const account=S.home.account_id;const vault=password===undefined?await openDeviceVault(account):await migrateLegacyVault(account,password);const drafts=await vault.load();await vault.verify();
 if(S.home?.account_id!==account||!S.session)return;
 S.vault=vault;S.drafts=drafts;$('vault-panel').classList.add('hidden');$('vault-form').reset();renderDrafts();
}
const SESSION_KEY='stock-phone-v2-auth:'+URL_BASE;
function saveSession(s){try{if(s?.refresh_token)localStorage.setItem(SESSION_KEY,JSON.stringify({refresh_token:s.refresh_token}));else localStorage.removeItem(SESSION_KEY);}catch{}}
let refreshInFlight=null;
async function startSession(result,password=null){
 S.session=result;saveSession(result);S.vault=null;S.drafts=[];
 try{await refreshHome();S.profile=await read('account.profile');if(S.home.enterprises.length===1&&S.home.partnerships.length===1)S.p=S.home.partnerships[0].id;S.preferences=normalizePreferences(S.profile.preferences);S.lang=S.preferences.language;restoreScope();applyPreferences(S.preferences);lang(false);}catch(e){S.session=null;S.home=null;S.data.clear();throw e;}
 $('login-layout').classList.add('hidden');$('login').classList.add('hidden');$('shell').classList.remove('hidden');$('logout').classList.remove('hidden');$('global-scan').classList.remove('hidden');$('vault-panel').classList.add('hidden');
 try{
  if(hasLegacyPending(S.home.account_id)){
   // Old encrypted work must be recovered with its original phrase; never discard it.
   $('vault-panel').classList.remove('hidden');if(password)await unlockVault(password);
  }else await unlockVault();
 }catch(e){notify('Protection locale non accessible. Les données existantes sont conservées ; reconnecte-toi pour réessayer.',true);}
 await render();
}
async function auth(email,password,signup=false){
 const result=await fetchJson(signup?'/auth/v1/signup':'/auth/v1/token?grant_type=password',{email,password});
 if(!result.access_token){notify('Confirme ton courriel, puis connecte-toi avec ton compte Supabase.');return;}
 await startSession(result,password);
}
async function token(force=false){
 if(!S.session)throw Error('Connexion requise.');
 if(force||(S.session.expires_at&&S.session.expires_at*1000<Date.now()+60000)){
   if(!refreshInFlight){const previous=S.session;refreshInFlight=(async()=>{const next=await fetchJson('/auth/v1/token?grant_type=refresh_token',{refresh_token:previous.refresh_token});if(S.session!==previous)throw Error('Session modifiée');S.session=next;saveSession(next);})().finally(()=>{refreshInFlight=null;});}await refreshInFlight;
 }
 return S.session.access_token;
}
async function rpc(op,d={},k=null){
 const req={op,d,k};let result;
 try{result=await fetchJson('/rest/v1/rpc/stock_phone_v2',req,await token());}
 catch(e){if(e.status!==401)throw e;result=await fetchJson('/rest/v1/rpc/stock_phone_v2',req,await token(true));}
 return result;
}
async function read(op,d={}){
 const key=JSON.stringify([op,d]);
 if(!navigator.onLine){if(S.data.has(key))return S.data.get(key);throw Error('Données non disponibles hors ligne.');}
 const v=await rpc(op,d);S.data.set(key,v);return v;
}
const nonfinancialDrafts=new Set(['lot.receive','inventory.move']);
async function write(op,d,requestId){
 if(!navigator.onLine&&!nonfinancialDrafts.has(op))throw Error('Cette opération doit être validée en ligne.');
 if(!S.vault)throw Error(hasLegacyPending(S.home.account_id)?'Récupère les anciennes opérations chiffrées avant de continuer.':'Protection automatique indisponible. Reconnecte-toi pour réessayer.');
 if(!navigator.onLine&&op==='lot.receive'&&d.all)throw Error('Hors ligne, sélectionne les articles individuellement.');
 if(!navigator.onLine&&op==='inventory.move'&&!d.expected_store_id)throw Error('Magasin d’origine requis pour le brouillon.');
 const id=await S.vault.reserve(op,d,requestId);
 if(!navigator.onLine){
  if(S.drafts.some(x=>x.k===id)){notify('Brouillon déjà enregistré.');return null;}
  const next=[...S.drafts,{op,d,k:id}];await S.vault.save(next);S.drafts=next;renderDrafts();notify('Brouillon chiffré conservé. Synchronise dès que tu es en ligne.');return null;
 }
 const r=await rpc(op,d,id);await S.vault.complete(id);S.data.clear();return r;
}

const actingIds=p=>p?.acting_enterprise_ids??S.home.enterprises.map(e=>e.id);
const partnerLabel=p=>p?.parties?.length>=2?p.parties.map(x=>x.name).join(' ↔ '):p?.name||'';
const enterpriseLabel=e=>e.name+(S.home.enterprises.filter(x=>x.name.trim().toLowerCase()===e.name.trim().toLowerCase()).length>1?(e.inventory_count>0?' · '+e.inventory_count+' produits':e.inventory_count===0?' · Sans stock':' · '+e.id.slice(0,6)):'');
async function refreshHome(){S.home=await read('home');if(!S.home.enterprises.some(x=>x.id===S.e))S.e=S.home.enterprises.find(x=>x.inventory_count>0)?.id||S.home.enterprises[0]?.id||'';const p=S.home.partnerships.find(x=>x.id===S.p);if(S.p&&(!p||!actingIds(p).includes(S.e))){S.p='';S.lot='';}}
const context=()=>({enterprise_id:S.e||null,partnership_id:S.p||null,store_id:S.s||null});
const owner=()=>S.home?.enterprises?.find(e=>e.id===S.e)?.role==='owner';
let stores=[],partner=null;
function selectMarkup(name,label,opts,value='',required=true){return '<label>'+esc(t(label))+'<select name="'+esc(name)+'" '+(required?'required':'')+'><option value="">'+esc(t('Choisir'))+'</option>'+opts.map(o=>'<option value="'+esc(o.v)+'" '+(String(o.v)===String(value)?'selected':'')+'>'+esc(o.label)+'</option>').join('')+'</select></label>'}
const field=(name,label,type='text',value='',required=true,extra='')=>'<label>'+esc(t(label))+'<input name="'+esc(name)+'" type="'+type+'" value="'+esc(value)+'" '+(required?'required':'')+' '+extra+'></label>';
const note=(name,label,required=false)=>'<label class="full">'+esc(t(label))+'<textarea name="'+esc(name)+'" '+(required?'required':'')+'></textarea></label>';
function section(title,content){return '<section class="section" data-section-key="'+esc(title)+'"><h2>'+esc(t(title))+'</h2>'+content+'</section>'}
function table(headers,rows){if(!rows.length)return '<div class="empty"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 5h16v14H4zM8 9h8M8 13h5"/></svg><span>'+esc(t('Aucune donnée'))+'</span></div>';return '<div class="table-wrap"><table role="table" class="'+(headers.length>3?'stack-table':'compact-table')+'"><thead role="rowgroup"><tr role="row">'+headers.map(h=>'<th scope="col" role="columnheader">'+esc(t(h))+'</th>').join('')+'</tr></thead><tbody role="rowgroup">'+rows.map(row=>'<tr role="row">'+row.map((cell,i)=>'<td role="cell" data-label="'+esc(t(headers[i]||''))+'"><div class="cell-value">'+cell+'</div></td>').join('')+'</tr>').join('')+'</tbody></table></div>';}

let moduleSummary='';
const tile=(label,value,icon,sub='')=>'<article class="hub-tile"><div class="tile-top"><span>'+esc(t(label))+'</span><span class="tile-icon">'+uiIcon(icon)+'</span></div><strong>'+esc(value)+'</strong>'+(sub?'<small>'+esc(t(sub))+'</small>':'')+'</article>';
const tabAction=(label,tab,icon)=>'<button type="button" class="hub-action" data-module-tab="'+esc(tab)+'">'+uiIcon(icon)+'<span>'+esc(t(label))+'</span></button>';
const pageAction=(label,page)=>'<button type="button" class="hub-action" data-quick-page="'+esc(page)+'">'+uiIcon(page)+'<span>'+esc(t(label))+'</span></button>';
const hub=(tiles,actions='',note='')=>'<div class="module-overview"><div class="hub-tiles">'+tiles+'</div>'+(note?'<p class="hub-note">'+esc(t(note))+'</p>':'')+(actions?'<div class="hub-actions">'+actions+'</div>':'')+'</div>';
function currencySums(rows,key){const sums=new Map();for(const x of rows){if(x[key]!=null&&x.currency)sums.set(x.currency,(sums.get(x.currency)||0n)+BigInt(x[key]));}return [...sums];}
const pageCount='Page chargée uniquement';
const countStatus=(rows,state)=>rows.filter(x=>x.status===state).length;
function metric(label,value){return '<div class="metric"><small>'+esc(t(label))+'</small><strong>'+esc(value)+'</strong></div>';}
let forms=[],buttons=[],fseq=0;
function actionTone(label){return /^(Refuser|Annuler|Révoquer|Supprimer|Annulation)/i.test(label)?'danger':/^(Demander|Approuver|Confirmer|Clôturer)/i.test(label)?'confirmation':'';}
function invoiceReview(raw){
 const lines=(raw||'').split(/\r?\n/).filter(x=>x.trim()&&!x.trim().startsWith('#'));
 if(!lines.length)return '<label class="full">Lignes à vérifier<textarea name="lines" required rows="4"></textarea></label>';
 const groups=new Map(),totals=new Map();let count=0;
 try{for(const [i,line] of lines.entries()){const a=line.split(';').map(x=>x.trim());const item=parseInvoiceRows(line)[0];const key=JSON.stringify([a[0],a[5],a[6]]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push({a,i});count+=Number(a[4]);totals.set(a[6],(totals.get(a[6])||0n)+BigInt(item.purchase_cost_minor));}parseInvoiceRows(lines.join('\n'));}catch(e){return '<p class="full">'+esc(e.message)+'</p><label class="full">Lignes à corriger<textarea name="lines" required rows="6">'+esc(raw)+'</textarea></label>';}
 const money=(n,c)=>new Intl.NumberFormat('fr-CA',{style:'currency',currency:c}).format(Number(n)/100);
 return '<div class="full" id="invoice-review"><div style="padding:16px;background:#edf4ef;border-radius:14px;color:#142c23"><strong>'+esc(count+' appareils')+'</strong><div style="font-size:1.4rem;font-weight:700">'+[...totals].map(([c,n])=>esc(money(n,c))).join(' · ')+'</div><small>Montant des achats à vérifier</small></div>'+[...groups.values()].map(g=>'<details style="margin-top:12px;border:1px solid #b6c9be;border-radius:12px;padding:12px"><summary style="cursor:pointer;font-weight:700">'+esc(g[0].a[0])+'<div style="font-weight:400">'+esc(g.length+' ligne(s) · '+g[0].a[5]+' '+g[0].a[6])+'</div></summary>'+g.map(({a,i})=>'<div style="border-top:1px solid #b6c9be;padding:12px 0;display:grid;gap:8px"><label>Produit<input data-invoice-row="'+i+'" data-invoice-col="0" value="'+esc(a[0])+'"></label><label>IMEI<input inputmode="numeric" data-invoice-row="'+i+'" data-invoice-col="2" value="'+esc(a[2])+'"></label><label>Coût total ('+esc(a[6])+')<input inputmode="decimal" data-invoice-row="'+i+'" data-invoice-col="5" value="'+esc(a[5])+'"></label></div>').join('')+'</details>').join('')+'<details style="margin-top:12px"><summary>Format avancé / CSV</summary><textarea name="lines" required rows="6">'+esc(lines.join('\n'))+'</textarea></details></div>';
}
function form(label,fields,handler){let id='f'+(++fseq);forms.push({id,handler});return '<form class="form-grid" id="'+id+'">'+fields+'<button class="'+actionTone(label)+'" type="submit">'+esc(t(label))+'</button></form>';}
function btn(label,handler,kind='secondary',localOnly=false){let id='b'+(++fseq);buttons.push({id,handler,localOnly});return '<button id="'+id+'" type="button" class="'+(kind==='secondary'&&actionTone(label)?actionTone(label):kind)+'">'+esc(t(label))+'</button>';}
function details(title,body){return '<details><summary>'+esc(t(title))+'</summary>'+body+'</details>';}
const clean=d=>Object.fromEntries(Object.entries(d).filter(([,v])=>v!==''&&v!=null));
function mutations(op,d,k){return write(op,clean(d),k);}
function distinguish(list,x){return list.filter(y=>y.name.trim().toLocaleLowerCase()===x.name.trim().toLocaleLowerCase()).length>1?x.name.trim()+' · '+x.id.slice(0,6):x.name;}
const scopeOptions=list=>list.map(x=>option(x.id,distinguish(list,x)));
function rememberScope(){if(S.preferences.space_preference!=='last'||!S.home?.account_id)return;try{localStorage.setItem('spv2-scope:'+S.home.account_id,JSON.stringify({e:S.e,p:S.p,s:S.s,noStore:!!S.noStore}));}catch{}}
function restoreScope(){if(S.preferences.space_preference!=='last')return;try{const v=JSON.parse(localStorage.getItem('spv2-scope:'+S.home.account_id)||'null');if(v&&S.home.enterprises.some(x=>x.id===v.e)&&(!v.p||S.home.partnerships.some(x=>x.id===v.p&&actingIds(x).includes(v.e)))){S.e=v.e;S.p=v.p||'';S.s=v.s||'';S.noStore=!!v.noStore;}}catch{}}
function scopedSelector(){
 let el=$('scope');const current=S.home.enterprises.find(x=>x.id===S.e),deal=S.home.partnerships.find(x=>x.id===S.p);
 $('scope-caption').innerHTML='<span class="scope-enterprise">'+esc(current?enterpriseLabel(current):t('Choisir'))+'</span><span class="scope-context">'+esc(deal?partnerLabel(deal):t('Stock personnel'))+'</span>';
 const panel=$('scope-panel');if(!panel.dataset.ready){panel.open=!matchMedia('(max-width:760px)').matches||!S.e;panel.dataset.ready='1';}
 el.innerHTML=selectMarkup('e','Entreprise',S.home.enterprises.map(e=>option(e.id,enterpriseLabel(e))),S.e,false)+selectMarkup('p','Partenariat',[option('personal',t('Stock personnel')),...S.home.partnerships.filter(p=>actingIds(p).includes(S.e)).map(p=>option(p.id,partnerLabel(p)+(p.status==='draft'?' · '+t('Brouillon'):'')))],S.p||'personal',false)+selectMarkup('s','Lieu de stockage',[...(owner()?[option('no-store',t('Sans magasin'))]:[]),...options(stores)],S.s||(owner()?'no-store':''),false);
 el.querySelector('[name=e]').onchange=async ev=>{S.e=ev.target.value;S.s='';S.noStore=false;S.p='';S.lot='';S.stockSearch='';S.device='';S.stockFilter='';S.stockDestination='';S.stockCategory='';S.transferTarget='';S.invoiceText=S.invoiceLines='';S.catalogChoice=null;await render();};el.querySelector('[name=p]').onchange=async ev=>{S.p=ev.target.value==='personal'?'':ev.target.value;S.lot='';S.stockSearch='';S.device='';S.stockFilter='';S.stockDestination='';S.stockCategory='';S.transferTarget='';S.invoiceText=S.invoiceLines='';S.catalogChoice=null;await render();};el.querySelector('[name=s]').onchange=async ev=>{S.noStore=ev.target.value==='no-store';S.s=S.noStore?'':ev.target.value;S.device='';S.catalogChoice=null;await render();};
}

const WORKSPACE_PAGES=new Set(['Accueil','Stock','Ventes','Achats','Lots','Caisses','Rapports','Historique']);
const workspaceMode=()=>S.workspaceMode||'global';
const workspaceActive=()=>workspaceMode()!=='scoped'&&WORKSPACE_PAGES.has(S.page);
const workspaceOwner=()=>S.home?.enterprises?.some(x=>x.role==='owner');
const workspaceFilters=()=>S.workspaceFilters||(S.workspaceFilters={store:'',partner:'',enterprise:'',search:'',status:'available',after:null});
const workspaceCart=()=>S.workspaceCart||(S.workspaceCart={lines:[],options:null});
const wsLabels={global:'Vue globale',store:'Par magasin',partner:'Par partenaire',personal:'Stock personnel',scoped:'Gestion détaillée'};
Object.assign(AR,{'Vue globale':'عرض شامل','Par magasin':'حسب المتجر','Par partenaire':'حسب الشريك','Gestion détaillée':'إدارة مفصلة','Tous les magasins':'كل المتاجر','Tous les partenaires':'كل الشركاء','Toutes les entreprises':'كل المؤسسات','Consultation uniquement':'للاطلاع فقط','Ajouter au panier':'إضافة إلى السلة','Opérations récentes':'العمليات الأخيرة','Trésorerie disponible':'السيولة المتاحة','Caisse de chaque espace':'صندوق كل مساحة','Valeur du stock autorisé':'قيمة المخزون المصرح به','Taux réel manquant':'سعر الصرف الفعلي مفقود','Téléphones disponibles':'هواتف متاحة','Bénéfices clôturés':'الأرباح المقفلة','Dettes fournisseurs':'ديون الموردين','Panier global':'سلة شاملة','Caisse par entreprise':'صندوق المؤسسة','Stock partagé':'مخزون مشترك','Prix de vente':'سعر البيع','Nouveau lot':'دفعة جديدة','Montant encaissé':'المبلغ المحصل','Ouvrir la fiche':'فتح البطاقة'});
function scope(){
 const panel=$('scope-panel');panel.classList.toggle('ws-modern',workspaceActive());if(workspaceActive())panel.open=true;
 $('scope-title').hidden=workspaceActive();
 $('scope-caption').hidden=workspaceActive();
 if(!workspaceActive()){
  scopedSelector();
  const el=$('scope'),back=document.createElement('button');back.type='button';back.className='secondary';back.textContent=t('Retour à la vue globale');back.onclick=()=>{S.page='Accueil';setWorkspaceMode('global');};el.prepend(back);
  for(const key of ['e','p','s']){const fld=el.querySelector('[name='+key+']');const cb=fld.onchange;fld.onchange=ev=>{S.workspaceMode='scoped';return cb(ev);};}
  return;
 }

 const el=$('scope'),f=workspaceFilters(),r=S.workspaceData;
 const stores=r?.stores||[],partners=r?.partners||[];
 const choices=[{mode:'global',id:'',name:t('Vue globale'),icon:'Stock'},...(stores.length>1?stores.map(x=>({mode:'store',id:x.id,name:x.name,icon:'Commerce',note:x.can_operate===false?t('Consultation uniquement'):x.country})):[]),...partners.map(x=>({mode:'partner',id:x.id,name:x.name,icon:'Partenariats'})),...(workspaceOwner()?[{mode:'personal',id:'',name:t('Stock personnel'),icon:'Personnel'}]:[])];
 const current=choices.find(x=>x.mode===workspaceMode()&&(x.mode!=='store'||x.id===f.store)&&(x.mode!=='partner'||x.id===f.partner));
 el.innerHTML='<details class="ws-switch"><summary><span>'+esc(t('Espace de travail'))+'</span><strong>'+esc(current?.name||t(wsLabels[workspaceMode()]))+'</strong></summary><div class="ws-switch-list">'+choices.map((x,i)=>'<button type="button" class="secondary '+(x===current?'ws-selected':'')+'" data-ws-choice="'+i+'">'+uiIcon(x.icon)+'<span>'+esc(x.name)+(x.note?'<small>'+esc(x.note)+'</small>':'')+'</span>'+(x===current?'✓':'')+'</button>').join('')+'</div></details>';
 el.querySelectorAll('[data-ws-choice]').forEach(btn=>btn.onclick=()=>{const x=choices[Number(btn.dataset.wsChoice)];setWorkspaceMode(x.mode,x.id);});
}
function setWorkspaceMode(mode,id=''){S.workspaceMode=mode;S.workspaceFilters={store:mode==='store'?id:'',partner:mode==='partner'?id:'',enterprise:'',search:'',status:'available',after:null};S.workspaceReturn=null;S.device='';S.data.clear();if(mode!=='scoped'&&!WORKSPACE_PAGES.has(S.page))S.page='Accueil';render();}
function wsOpenScope(row,page='Stock'){
 const e=row.enterprise_id,own=S.home.enterprises.find(x=>x.id===e);
 if(!own)return notify(t('Consultation uniquement'),true);
 S.workspaceReturn=page==='Stock'?{mode:workspaceMode(),filters:{...workspaceFilters()}}:null;
 S.workspaceMode='scoped';S.e=e;S.p=row.partnership_id||'';S.s=row.store_id||'';S.noStore=!S.s;S.lot='';S.device='';S.stockSearch='';
 if(page==='Stock'){stockLookup(row.id,row.id);render();}
 else{if(page==='Lots'){S.lot=row.id;tabState.set('Lots','Suivi');}goPage(page);}
}
function wsDetailed(page=S.page){const previousMode=workspaceMode();S.workspaceMode='scoped';S.workspaceReturn=null;const f=workspaceFilters(),r=S.workspaceData;
 const st=r?.stores?.find(x=>x.id===f.store);if(st&&st.can_operate===false){S.workspaceMode=previousMode;return notify(t('Consultation uniquement'),true);}if(f.enterprise&&!S.home.enterprises.some(x=>x.id===f.enterprise)){S.workspaceMode=previousMode;return notify(t('Consultation uniquement'),true);}if(st&&S.home.enterprises.some(x=>x.id===st.enterprise_id)){S.e=st.enterprise_id;S.s=st.id;}
 if(f.enterprise&&S.home.enterprises.some(x=>x.id===f.enterprise)){S.e=f.enterprise;S.s=st?.enterprise_id===S.e?st.id:'';}
 if(f.partner){const p=S.home.partnerships.find(x=>x.id===f.partner);if(p){if(!actingIds(p).includes(S.e)){S.e=actingIds(p)[0]||S.e;S.s='';}S.p=p.id;}}
 else if(previousMode==='personal')S.p='';
 S.device='';S.stockSearch='';goPage(page);}
const wsAll=(name,label,opts,value)=>'<label>'+esc(t(label))+'<select name="'+esc(name)+'"><option value="">'+esc(t('Tous'))+'</option>'+opts.map(o=>'<option value="'+esc(o.v)+'" '+(o.v===value?'selected':'')+'>'+esc(o.label)+'</option>').join('')+'</select></label>';
const wsScopeName=x=>x.partner_name|| (x.partnership_id?t('Stock partagé'):t('Stock personnel'));
const wsCash=arr=>arr.length?arr.map(x=>fmt(x.amount_minor,x.currency)).join(' · '):'—';
const wsBtn=(label,data,value='',secondary=true)=>'<button type="button" '+(secondary?'class="secondary" ':'')+'data-ws-'+data+'="'+esc(value)+'">'+esc(t(label))+'</button>';
const wsCell=v=>esc(v??'—');
const wsDate=v=>esc(date(v));
const wsHeader=(label,body)=>section(label,body);
function workspaceCartMarkup(){
 const st=workspaceCart();if(!st.lines.length)return '';
 const cart=st.lines,ar=S.lang==='ar';
 const trash='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg>';
 return '<section class="section ws-cart ws-cart-premium" id="workspace-cart"><details class="ws-cart-box" '+(st.collapsed===false?'open':'')+'><summary class="ws-cart-summary"><span class="ws-cart-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 3h3l3 13h11l3-9H6"/><circle cx="9" cy="20" r="1"/><circle cx="19" cy="20" r="1"/></svg></span><h2>'+esc(ar?'سلة البيع':'Panier de vente')+' <span class="ws-cart-count">'+cart.length+'</span></h2><span class="ws-cart-chevron" aria-hidden="true">×</span></summary><div class="ws-cart-body"><div class="ws-cart-clear">'+wsBtn('Vider','cart-clear')+'</div><p class="muted ws-cart-store">'+esc(cart[0].store_name||'')+'</p>'+
 cart.map((x,i)=>'<div class="ws-cart-line">'+stockModelImage(x.name)+'<div class="ws-cart-device"><strong>'+esc(x.name)+'</strong><small>'+esc([x.storage,x.color,wsScopeName(x)].filter(Boolean).join(' · '))+'</small><small dir="ltr">'+esc(x.imei||'')+'</small></div><button type="button" class="secondary ws-cart-remove" data-ws-cart-remove="'+esc(x.id)+'" aria-label="'+esc(t('Retirer'))+'" title="'+esc(t('Retirer'))+'">'+trash+'</button><label class="ws-cart-price">'+esc(t('Prix de vente'))+'<span class="ws-cart-input"><input inputmode="decimal" data-ws-price="'+i+'" value="'+esc(x.price)+'" '+(x.canEdit?'':'readonly')+'><span>'+esc(x.price_currency||'')+'</span></span></label></div>').join('')+
 '<div class="ws-cart-total"><span>'+esc(t('Total'))+'</span><strong id="ws-total">—</strong></div>'+wsBtn('Finaliser la vente','checkout','',false)+'<div id="ws-checkout-form"></div></div></details></section>';
}
async function viewWorkspace(){
 const f=workspaceFilters(),mode=workspaceMode(),r=await read('workspace.read',{mode,enterprise_id:f.enterprise||null,store_id:f.store||null,partnership_id:f.partner||null,search:['Stock','Ventes'].includes(S.page)?f.search:'',status:['Stock','Ventes'].includes(S.page)?f.status:'available',stock_view:S.page==='Stock',location:S.page==='Stock'?f.location||'':'',group:S.page==='Stock'?f.group||null:null,after:['Stock','Ventes'].includes(S.page)?f.after:null});if(['Lots','Accueil'].includes(S.page)&&r.financial&&r.lots?.length){
  const tracking=await rpc('ship.progress',{lots:r.lots.map(l=>l.id)});
  for(const l of r.lots){const p=tracking[l.id];l.status=stage127({...l,items:l.items||p?.waiting},p);}
 }
 S.workspaceData=r;scope();
 const val=r.valuation||{},sales=r.sales_totals||[],cash=r.cash_totals||[],home=S.page==='Accueil',stock=S.page==='Stock',sale=S.page==='Ventes',finance=r.financial,shopScope=mode==='store'||!!f.store;
 const filter='<section class="section ws-filter"><details class="ws-filter-details"><summary>'+esc(t('Filtres'))+'</summary><div class="ws-filter-grid">'+wsAll('ws_enterprise','Entreprise',Array.from(new Map(r.stores.map(x=>[x.enterprise_id,x.enterprise_name])).entries()).map(([v,l])=>option(v,l)),f.enterprise)+wsAll('ws_store','Magasin',r.stores.filter(x=>!f.enterprise||x.enterprise_id===f.enterprise).map(x=>option(x.id,x.name+' · '+x.country)),f.store)+(finance&&mode!=='personal'?wsAll('ws_partner','Partenariat',r.partners.map(x=>option(x.id,x.name)),f.partner):'')+'</div></details>'+
 ((stock||sale)?'<form id="ws-search"><div class="ws-filter-grid">'+field('search','Rechercher','search',f.search,false,'placeholder="Modèle / IMEI"')+selectMarkup('status','Statut',[option('available',t('Disponible')),option('all',t('Tous')),option('reserved',t('Réservé')),option('transit',t('En transit')),option('sold',t('Vendu')),option('incident',t('Incident')),option('returned',t('Retourné'))],f.status,false)+'</div><div class="ws-filter-actions"><button type="submit">'+esc(t('Rechercher'))+'</button>'+wsBtn('Scanner','scan')+wsBtn('Réinitialiser','reset')+'</div></form>':'')+
 (shopScope&&finance?'<p class="muted">'+esc(t('Les caisses, achats facturés et dettes fournisseurs sont rattachés à l’entreprise, pas au magasin.'))+'</p>':'')+'</section>';
 const ratePartners=home&&finance&&mode!=='personal'?r.partners.filter(x=>!f.partner||x.id===f.partner):[];
 const rateRows=await Promise.all(ratePartners.map(async x=>{const p=S.home.partnerships.find(y=>y.id===x.id);const e=p&&actingIds(p).find(id=>S.home.enterprises.some(y=>y.id===id&&y.role==='owner'));let rate=null;if(e)try{const detail=await read('partnership',{enterprise_id:e,partnership_id:x.id});const n=Number(detail?.valuation?.rate);if(Number.isFinite(n)&&n>0)rate=n;}catch{}return {name:x.name,rate};}));
 const rateMarkup=rateRows.length?'<div style="border-top:1px solid #426052;padding-top:10px;display:grid;gap:8px"><small>'+esc(S.lang==='ar'?'سعر الصرف لكل شراكة':'Taux par partenariat')+'</small>'+rateRows.map(x=>'<div style="display:flex;align-items:center;gap:8px;justify-content:space-between"><span style="color:#fff;font-size:13px">'+esc(x.name)+'</span><b style="color:#d6ad70;font-size:13px">'+esc(x.rate===null?'—':x.rate.toLocaleString(S.lang==='ar'?'ar-DZ':'fr-CA',{minimumFractionDigits:2,maximumFractionDigits:4})+' DA/CAD')+'</b></div>').join('')+'</div>':'';
 const kpis='<div class="ws-kpis">'+(home&&finance?'<article class="ws-stock-hero"><div class="tile-top"><span>'+esc(t('Valeur du stock autorisé'))+'</span>'+uiIcon('Stock')+'</div><strong>'+esc(val.dzd==null?'—':fmt(val.dzd,'DZD'))+'</strong><small>'+esc(val.missing_dzd?String(val.missing_dzd)+' '+t('Taux réel manquant'):'')+'</small><div class="ws-hero-bottom"><span>'+esc(t('Valeur CAD'))+'<b>'+esc(val.cad==null?'—':fmt(val.cad,'CAD'))+'</b><small>'+esc(val.missing_cad?String(val.missing_cad)+' '+t('Taux réel manquant'):'')+'</small></span><span>'+esc(t('Téléphones disponibles'))+'<b>'+esc(r.quantity)+'</b></span></div>'+rateMarkup+'</article>':(tile(!['Stock','Ventes'].includes(S.page)||f.status==='available'?'Téléphones disponibles':'Téléphones affichés',r.quantity,'Stock',String(r.count)+' '+t('Produits'))+
 (finance&&['Accueil','Stock','Rapports'].includes(S.page)?tile('Valeur du stock autorisé',val.dzd==null?'—':fmt(val.dzd,'DZD'),'Stock',val.missing_dzd?String(val.missing_dzd)+' '+t('Taux réel manquant'):'DZD')+tile('Valeur CAD',val.cad==null?'—':fmt(val.cad,'CAD'),'Stock',val.missing_cad?String(val.missing_cad)+' '+t('Taux réel manquant'):'CAD'):'')))+
 (finance&&['Accueil','Caisses','Rapports'].includes(S.page)?tile('Trésorerie disponible',wsCash(cash),'Caisses'):'')+
 (finance&&['Accueil','Ventes','Rapports'].includes(S.page)?tile('Montant encaissé',wsCash(sales.map(x=>({...x,amount_minor:x.paid_minor}))),'Ventes')+tile('Créances restantes',wsCash(sales.map(x=>({...x,amount_minor:x.due_minor}))),'Caisses'):'')+
 (finance&&['Accueil','Lots','Rapports'].includes(S.page)?tile('Bénéfices clôturés',fmt(r.profit_dzd,'DZD'),'Rapports')+tile('Lots',r.lot_count,'Lots'):'')+
 (finance&&['Accueil','Achats','Rapports'].includes(S.page)?tile('Factures d’achat',r.purchase_count,'Achats'):'')+'</div>';
 let content=(home?'':filter)+kpis;
 if(finance&&val.native?.length&&['Stock','Rapports','Accueil'].includes(S.page))content+='<p class="ws-native">'+esc(t('Coûts en devises d’origine'))+' : '+esc(wsCash(val.native))+' · '+esc(t('Conversion au taux moyen pondéré réel de chaque partenariat.'))+'</p>';
 if(home)content+='<div class="ws-actions">'+['Stock','Ventes',...(finance?['Achats','Lots','Caisses','Rapports']:[])].map(p=>wsBtn(p,'page',p)).join('')+'</div>';
 if(stock||sale){
  const st=workspaceCart();if(st.lines.length)content+=workspaceCartMarkup();
  const cards=stock?workspaceStockList(r,f,st):r.rows.map(x=>'<article class="ws-phone"><div class="ws-phone-top"><span class="tile-icon">'+uiIcon('Stock')+'</span><div><strong>'+esc(x.name)+'</strong><small>'+esc([x.color,x.storage,x.grade].filter(Boolean).join(' · '))+'</small></div><span class="ws-badge">'+esc(t(statusMap[x.status]||x.status))+'</span></div><div class="ws-phone-meta"><div><small>'+esc(t('Magasin'))+'</small><strong>'+esc([x.store_name,x.store_country].filter(Boolean).join(' · ')||t('Sans magasin'))+'</strong></div><div><small>'+esc(t('Partenariat'))+'</small><strong>'+esc(wsScopeName(x))+'</strong></div>'+(x.price_minor!=null?'<div><small>'+esc(t('Prix de vente'))+'</small><strong>'+fmt(x.price_minor,x.price_currency)+'</strong></div>':'')+(x.financial&&x.cost_dzd!=null?'<div><small>'+esc(t('Coût'))+'</small><strong>'+fmt(x.cost_dzd,'DZD')+'</strong></div>':'')+'</div>'+
  (x.imei?'<small class="ws-imei" dir="ltr">'+esc(x.imei)+'</small>':'')+'<div class="ws-phone-actions">'+(x.can_open?wsBtn('Ouvrir la fiche','open',x.id):'')+(x.can_sell&&x.status==='available'&&x.tracking==='serial'?(st.lines.some(y=>y.id===x.id)?'<span class="ws-readonly">'+esc(t('Dans le panier'))+'</span>':wsBtn('Ajouter au panier','add',x.id,false)):'')+(!x.can_open&&!x.can_sell?'<span class="ws-readonly">'+esc(t('Consultation uniquement'))+'</span>':'')+'</div></article>').join('');
  content+=wsHeader('Stock','<div class="'+(stock?'ws-stock-list':'ws-phone-list')+'">'+(cards||'<p class="muted">'+esc(t('Aucune donnée'))+'</p>')+'</div><div class="ws-actions">'+(f.after?wsBtn('Première page','first'):'')+(r.has_more?wsBtn('Suivant','next'):'')+'</div>');
 }
 if(home&&finance){
 const compact=(title,page,rows)=>wsHeader(title,'<div class="ws-actions">'+wsBtn('Voir tout','page',page)+'</div><div class="ws-recent-list">'+(rows.join('')||'<p class="muted">'+esc(t('Aucune donnée'))+'</p>')+'</div>');
 const item=(icon,name,meta,value,action='',id='')=>'<'+(action?'button type="button" data-ws-'+action+'="'+esc(id)+'"':'article')+' class="ws-recent-row"><span class="tile-icon">'+uiIcon(icon)+'</span><span class="ws-recent-info"><strong>'+esc(name||'—')+'</strong><small>'+esc(meta)+'</small></span><span class="ws-recent-value">'+esc(value)+'</span>'+(action?'</button>':'</article>');
 const groups=new Map();for(const w of r.wallets){const key=w.partnership_id||'personal';if(!groups.has(key))groups.set(key,{name:wsScopeName(w),curr:new Map(),historical:false});const g=groups.get(key);g.curr.set(w.currency,(g.curr.get(w.currency)||0n)+BigInt(w.balance));if(/rapprocher/i.test(w.name))g.historical=true;}
 content+=compact('Caisses par partenariat','Caisses',[...groups.values()].map(g=>item('Caisses',g.name,g.historical?t('Solde historique à rapprocher'):'',[...g.curr].map(([cur,n])=>fmt(n,cur)).join(' · '))));
 content+=compact('Ventes récentes','Ventes',r.sales.slice(0,3).map(x=>item('Stock',x.product,wsScopeName(x)+' · '+wsDate(x.created_at).slice(0,10)+' · '+t(BigInt(x.paid)>=BigInt(x.amount)?'Payé intégralement':'Paiement partiel'),fmt(x.amount,x.currency),x.can_open?'sale':'',x.id)));
 content+=compact('Factures d’achat récentes','Achats',r.purchases.slice(0,3).map(x=>item('Achats',x.supplier,wsScopeName(x)+' · '+wsDate(x.created_at).slice(0,10),String(x.item_count)+' '+t('Produits'),'page','Achats')));
 content+=compact('Lots récents','Lots',r.lots.slice(0,3).map(x=>item('Lots',x.reference,x.partner_name||'',t(statusMap[x.status]||x.status),'lot',x.id)));
 }else{
 if(finance&&(home||S.page==='Caisses'||S.page==='Rapports')){
  content+=wsHeader('Caisse de chaque espace',r.wallets.length?'<div class="ws-wallet-list">'+r.wallets.map(w=>'<article class="ws-wallet"><div><strong>'+esc(w.name)+'</strong><small>'+esc(w.enterprise_name)+' · '+esc(wsScopeName(w))+'</small></div><strong>'+fmt(w.balance,w.currency)+'</strong></article>').join('')+'</div>':'<p class="muted">'+esc(t('Aucune donnée'))+'</p>');
 }
 if((finance&&['Accueil','Rapports'].includes(S.page))||sale)content+=wsHeader('Ventes récentes',table(['Produit','Magasin','Partenariat','Date','Prix de vente','Encaissé','Dette','Action'],r.sales.map(x=>[wsCell(x.product),wsCell(x.store_name),wsCell(wsScopeName(x)),wsDate(x.created_at),fmt(x.amount,x.currency),fmt(x.paid,x.currency),fmt((BigInt(x.amount)-BigInt(x.paid)-BigInt(x.written))>0n?BigInt(x.amount)-BigInt(x.paid)-BigInt(x.written):0n,x.currency),x.can_open?wsBtn('Ouvrir','sale',x.id):esc(t('Consultation uniquement'))])));
 if(finance&&['Achats','Accueil','Rapports'].includes(S.page))content+=wsHeader('Factures d’achat récentes',table(['Fournisseur','Référence','Entreprise','Partenariat','Quantité','Date'],r.purchases.map(x=>[wsCell(x.supplier),wsCell(x.invoice_reference),wsCell(x.enterprise_name),wsCell(wsScopeName(x)),wsCell(x.item_count),wsDate(x.created_at)])));
 if(finance&&['Lots','Accueil','Rapports'].includes(S.page))content+=wsHeader('Lots récents',table(['Lot','Partenariat','Statut','Bénéfice','Action'],r.lots.map(x=>[wsCell(x.reference),wsCell(x.partner_name),wsCell(t(statusMap[x.status]||x.status)),fmt(x.profit_dzd_minor,'DZD'),wsBtn('Ouvrir','lot',x.id)])));
 }
 if(finance&&['Caisses','Rapports','Historique'].includes(S.page))content+=wsHeader('Opérations récentes',table(['Caisse','Entreprise','Partenariat','Type','Montant','Date'],r.ledger.map(x=>[wsCell(x.name),wsCell(x.enterprise_name),wsCell(x.partner_name||t('Stock personnel')),wsCell(t(x.kind)),fmt(x.amount,x.currency),wsDate(x.created_at)])));
 if(finance&&['Caisses','Rapports','Achats'].includes(S.page))content+=wsHeader('Dettes fournisseurs',r.debts.length?'<strong>'+esc(wsCash(r.debts))+'</strong>':'<p>—</p>');
 if(!finance&&sale)content+=wsHeader('Ventes',wsBtn('Gérer les ventes','detailed'));
 if(finance&&['Achats','Lots','Caisses'].includes(S.page))content+='<div class="ws-actions">'+wsBtn(S.page==='Achats'?'Nouvel achat':S.page==='Lots'?'Lots et brouillons':'Gérer les caisses','detailed','',false)+'</div>';
 if(S.workspaceReceipt&&sale)content+='<div class="section"><h2>'+esc(t('Dernière vente'))+'</h2><strong>'+fmt(S.workspaceReceipt.total_minor,S.workspaceReceipt.currency)+'</strong>'+wsBtn('Imprimer le reçu','receipt')+'</div>';
 return '<div id="workspace-global">'+content+'</div>';
}
function workspaceDecimal(value){const s=String(value??'').replace(',','.').trim();if(!/^\d{1,9}(\.\d{1,2})?$/.test(s))throw Error('Prix invalide');const [a,b='']=s.split('.');return BigInt(a)*100n+BigInt(b.padEnd(2,'0'));}
function workspaceTotal(){const st=workspaceCart();return st.lines.reduce((a,x)=>a+workspaceDecimal(x.price),0n);}
function wsRefreshTotal(){const el=$('ws-total');if(!el)return;try{el.textContent=fmt(workspaceTotal(),workspaceCart().lines[0]?.price_currency||'');}catch{el.textContent='—';}}
function bindWorkspace(){
 const root=$('workspace-global');if(!root)return;
 const r=S.workspaceData,f=workspaceFilters(),st=workspaceCart();
 for(const [name,key] of [['ws_enterprise','enterprise'],['ws_store','store'],['ws_partner','partner']]){const field=root.querySelector('[name='+name+']');if(field)field.onchange=()=>{f[key]=field.value;if(key==='enterprise')f.store='';f.after=null;f.group=null;render();};}
 const search=$('ws-search');if(search){search.onsubmit=e=>{e.preventDefault();f.search=search.elements.search.value.trim();f.status=search.elements.status.value||'available';f.after=null;f.group=null;render();};search.elements.status.onchange=()=>{f.status=search.elements.status.value||'available';f.after=null;f.group=null;render();};}
 const cartBox=root.querySelector('.ws-cart-box');if(cartBox)cartBox.addEventListener('toggle',()=>{st.collapsed=!cartBox.open;});
 root.querySelectorAll('[data-ws-price]').forEach(el=>el.oninput=()=>{st.lines[Number(el.dataset.wsPrice)].price=el.value;st.options=null;$('ws-checkout-form').replaceChildren();wsRefreshTotal();});
 const on=(key,fn)=>root.querySelectorAll('[data-ws-'+key+']').forEach(b=>b.onclick=async()=>{try{await fn(b.getAttribute('data-ws-'+key),b);}catch(e){notify(e.message,true);}});
 on('detailed',()=>wsDetailed());on('page',p=>goPage(p));on('first',()=>{f.after=null;render();});on('next',()=>{f.after=r.rows.at(-1)?.id||null;render();});on('reset',()=>{f.search='';f.status='available';f.after=null;f.location='';f.group=null;render();});
 on('location',v=>{f.location=v;f.group=null;f.after=null;render();});on('group-toggle',()=>{f.grouped=f.grouped===false;render();});on('group-more',v=>{f.group=JSON.parse(v);f.after=null;render();});on('group-reset',()=>{f.group=null;f.after=null;render();});
 on('open',id=>{const x=r.rows.find(x=>x.id===id);if(x?.can_open)wsOpenScope(x);});
 root.querySelectorAll('.ws-stock-row').forEach(card=>{
 const id=card.querySelector('[data-ws-stock-select]')?.value,x=r.rows.find(y=>y.id===id);
 if(!x?.can_open)return;
 card.classList.add('ws-stock-clickable');
 card.addEventListener('click',e=>{if(e.defaultPrevented||e.target.closest('button,input,label,a,select,textarea,[role="button"]'))return;wsOpenScope(x);});
 });

 on('sale',id=>{const x=r.sales.find(x=>x.id===id);if(x?.can_open){if(x.financial&&x.inventory_id)wsOpenScope({...x,id:x.inventory_id},'Stock');else wsOpenScope(x,'Ventes');}});
 on('lot',id=>{const x=r.lots.find(x=>x.id===id),p=S.home.partnerships.find(y=>y.id===x?.partnership_id);if(!x)return;if(!x.partnership_id){wsOpenScope({...x,enterprise_id:x.destination_enterprise_id,store_id:null},'Lots');return;}if(!p)return;const e=[x.destination_enterprise_id,...actingIds(p)].find(e=>actingIds(p).includes(e)&&S.home.enterprises.some(y=>y.id===e&&y.role==='owner'));if(e)wsOpenScope({...x,enterprise_id:e,store_id:null},'Lots');});
 const addRows=rows=>{const candidates=rows.filter(x=>x?.can_sell&&x.status==='available'&&x.tracking==='serial'&&!st.lines.some(y=>y.id===x.id));if(!candidates.length)return;const store=st.lines[0]?.store_id||candidates[0].store_id;if(!store||candidates.some(x=>x.store_id!==store))throw Error('Le panier doit rester dans le même magasin. Termine la vente en cours.');if(st.lines.length+candidates.length>100)throw Error('100 téléphones maximum.');const lines=candidates.map(x=>{const canEdit=S.home.enterprises.some(e=>e.id===x.enterprise_id&&e.role==='owner');if(!canEdit&&!x.price_minor)throw Error('Le propriétaire doit d’abord définir le prix de vente.');return {...x,price:x.price_minor==null?'':(Number(x.price_minor)/100).toFixed(2),price_currency:x.store_country==='DZ'?'DZD':'CAD',canEdit};});st.lines.push(...lines);st.options=null;render();};
 on('add',id=>addRows([r.rows.find(x=>x.id===id)]));
 const selected=()=>[...root.querySelectorAll('[data-ws-stock-select]:checked')].map(b=>r.rows.find(x=>x.id===b.value)).filter(Boolean);
 const updateStock=()=>{const selectedRows=selected();const count=$('ws-stock-selected');if(!count)return;count.textContent=stockNum(selectedRows.length);const print=root.querySelector('[data-ws-stock-print]'),add=root.querySelector('[data-ws-stock-add]');print.disabled=!selectedRows.some(x=>x.imei&&x.can_open);add.disabled=!selectedRows.length||!selectedRows.every(x=>x.can_sell&&x.status==='available'&&x.tracking==='serial');};
 if($('ws-stock-all')){$('ws-stock-all').onchange=e=>{root.querySelectorAll('[data-ws-stock-select]').forEach(b=>b.checked=e.target.checked);updateStock();};root.querySelectorAll('[data-ws-stock-select]').forEach(b=>b.onchange=updateStock);updateStock();}
 on('stock-print',()=>stockPrintBatch(selected().filter(x=>x.can_open&&x.imei)));on('stock-add',()=>addRows(selected()));
 on('cart-remove',id=>{st.lines=st.lines.filter(x=>x.id!==id);st.options=null;render();});on('cart-clear',()=>{st.lines=[];st.options=null;render();});
 on('scan',async()=>{const code=await scanCode();if(code&&root.isConnected){f.search=code;f.status='all';f.after=null;f.location='';f.group=null;render();}});
 on('checkout',async(_,b)=>{b.disabled=true;try{await wsCheckoutForm();}finally{b.disabled=false;}});
 on('receipt',()=>printReceipt(S.workspaceReceipt));wsRefreshTotal();
}
async function wsCheckoutForm(){
 const st=workspaceCart(),root=$('ws-checkout-form');if(!root||!st.lines.length)return;const total=workspaceTotal();if(total<=0n||st.lines.some(x=>workspaceDecimal(x.price)<=0n))throw Error('Renseigne tous les prix de vente.');
 const key=JSON.stringify(st.lines.map(x=>x.id)),opts=await read('workspace.checkout.options',{lines:st.lines.map(x=>({inventory_id:x.id}))});if(!root.isConnected||key!==JSON.stringify(st.lines.map(x=>x.id)))return;
 const cur=opts.currency,ctx={enterprise_id:opts.enterprise_id,store_id:opts.store_id,partnership_id:null};
 const ar=S.lang==='ar';
 root.innerHTML='<form id="ws-finalize" class="ws-checkout-premium"><div class="ws-checkout-head"><h3>'+esc(t('Finaliser la vente'))+'</h3><button type="button" class="secondary" data-checkout-back>'+esc(ar?'رجوع':'Retour')+'</button></div><div class="ws-checkout-amount"><small>'+esc(ar?'المبلغ الإجمالي':'Total de la vente')+' · '+st.lines.length+' '+esc(ar?'هاتف':'tél.')+'</small><strong>'+esc(fmt(total,cur))+'</strong></div><div class="ws-checkout-section-label">'+esc(ar?'العميل':'Client')+'</div>'+clientSelector([],st.lines.length>1,ctx)+
 opts.groups.map((g,i)=>g.wallets.length===1?'<input type="hidden" name="wallet_'+i+'" value="'+esc(g.wallets[0].id)+'"><p class="muted">'+esc(t('Caisse')+' · '+g.name+' : '+g.wallets[0].name)+'</p>':'<input type="hidden" name="wallet_'+i+'" value=""><p class="muted">'+esc(t('Aucune caisse compatible.'))+'</p>').join('')+
 '<div class="ws-checkout-section-label">'+esc(ar?'الدفع':'Paiement')+'</div><label class="inline-check ws-payment-toggle"><input type="checkbox" name="full" checked>'+esc(t('Paiement complet'))+'</label><div id="ws-credit" hidden>'+field('paid','Montant encaissé','text','',false,'inputmode="decimal"')+field('due_date','Échéance','date','',false)+'<div class="ws-checkout-balance"><span>'+esc(ar?'المتبقي':'Reste à payer')+'</span><strong id="ws-credit-balance">—</strong></div></div><p class="muted">'+esc(t('Le paiement est réparti entre les articles et leurs espaces respectifs.'))+'</p><button type="submit">'+esc(t('Confirmer la vente'))+' · '+fmt(total,cur)+'</button><p role="alert" class="form-error" hidden></p></form>';
 const form=$('ws-finalize');form.querySelector('[data-checkout-back]').onclick=()=>{root.innerHTML='';};const err=form.querySelector('[role=alert]'),full=form.elements.full;form.querySelector('.client-open').onclick=e=>openClients(e.currentTarget);
 full.onchange=()=>{$('ws-credit').hidden=full.checked;form.elements.customer_id.required=st.lines.length>1||!full.checked;form.elements.paid.required=!full.checked;form.elements.due_date.required=!full.checked;};
 const balance=$('ws-credit-balance');if(balance){const updateBalance=()=>{try{const p=workspaceDecimal(form.elements.paid.value||'0');balance.textContent=p>=0n&&p<=total?fmt(total-p,cur):'—';}catch{balance.textContent='—';}};form.elements.paid.addEventListener('input',updateBalance);updateBalance();}
 let submission=null,request=null;form.onsubmit=async ev=>{ev.preventDefault();if(!form.reportValidity())return;const b=form.querySelector('button[type=submit]');b.disabled=true;err.hidden=true;try{
 if(!navigator.onLine)throw Error('Connexion requise');if(key!==JSON.stringify(st.lines.map(x=>x.id)))throw Error('Panier modifié.');
 const amount=full.checked?total:workspaceDecimal(form.elements.paid.value);if(amount<0n||amount>total||(!full.checked&&amount===total))throw Error('Montant encaissé invalide.');const money=st.lines.map(x=>workspaceDecimal(x.price));let remaining=amount;
 const shares=money.map(a=>{const v=amount*a/total;remaining-=v;return v;});for(let i=shares.length-1;i>=0&&remaining>0n;i--){const add=money[i]-shares[i]<remaining?money[i]-shares[i]:remaining;shares[i]+=add;remaining-=add;}
 const lines=st.lines.map((x,i)=>{const g=opts.groups.findIndex(g=>(g.partnership_id||null)===(x.partnership_id||null));if(g<0)throw Error('Espace modifié');const wallet=form.elements['wallet_'+g].value;if(!wallet)throw Error(t('Aucune caisse compatible.'));return {inventory_id:x.id,amount_minor:String(money[i]),paid_minor:String(shares[i]),wallet_id:wallet};});
 const data={lines,customer_id:form.elements.customer_id.value||null,due_date:full.checked?null:form.elements.due_date.value};const payload=JSON.stringify(data);if(payload!==submission){request=crypto.randomUUID();submission=payload;}
 const result=await write('workspace.checkout',data,request);S.workspaceReceipt=result;st.lines=[];st.options=null;S.data.clear();notify(t('Vente enregistrée.'));S.page='Ventes';await refreshHome();await render();
 }catch(e){err.textContent=e.message;err.hidden=false;notify(e.message,true);}finally{b.disabled=false;}};
}
async function workspaceSmartScan(){
 const account=S.home?.account_id,scan=await scanCode({details:true}),code=scan?.code;if(!code||account!==S.home?.account_id)return;
 if(await detect97(code))return;const r=await read('workspace.read',{mode:'global',search:code,status:'all'});if(account!==S.home?.account_id)return;
 const matches=r.rows;
 if(matches.length===1&&matches[0].can_open){wsOpenScope(matches[0]);return;}
 S.workspaceMode='global';S.workspaceFilters={store:'',partner:'',enterprise:'',search:code,status:'all',after:null};S.page='Stock';await render();
 if(!r.rows.length){
 const dialog=document.createElement('dialog');dialog.className='scanner-dialog';dialog.innerHTML='<div class="toolbar"><h2>'+esc(t('Aucun téléphone trouvé dans cet espace.'))+'</h2><button type="button" class="secondary" data-close>×</button></div><p dir="ltr">'+esc(code)+'</p>';
 const chosen=S.home.enterprises.find(x=>x.id===S.e&&x.role==='owner')||S.home.enterprises.find(x=>x.role==='owner');
 if(chosen&&scanCandidates(code).some(x=>x.kind!=='id')){const b=document.createElement('button');b.type='button';b.textContent=t('Préparer un achat');b.onclick=()=>{dialog.close();S.workspaceMode='scoped';if(S.e!==chosen.id){S.e=chosen.id;S.p=S.s='';}S.catalogChoice={tracking:'serial',scanIdentity:scan,name:scan.details?.name,attributes:scan.details};tabState.set('Achats','Achat unitaire');goPage('Achats');};dialog.append(b);}
 document.body.append(dialog);dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.showModal();
 }
}

// Presentation-only navigation; each action opens the existing authorized view.
const NAV_GROUPS=[['', ['Accueil']],['Commerce',['Stock','Achats','Ventes','Lots']],['Finance',['Partenariats','Caisses','Rapports','Confirmations']],['Administration',['Outils','Entreprises','Historique','Réglages']]];
const ICONS={Achats:'<path d="M3 8h18l-2 12H5zM8 8V6a4 4 0 1 1 8 0v2M12 11v6M9 14h6"/>',Accueil:'<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-7h6v7"/>',Stock:'<path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>',Ventes:'<path d="M4 6h16l-2 10H7L4 6ZM4 6 3 3H1"/><circle cx="9" cy="20" r="1"/><circle cx="17" cy="20" r="1"/>',Lots:'<path d="M2 6h13v12H2zM15 10h4l3 4v4h-7"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="19" r="2"/>',Partenariats:'<circle cx="8" cy="8" r="3"/><circle cx="17" cy="8" r="3"/><path d="M2 20v-2a6 6 0 0 1 12 0v2M15 14a5 5 0 0 1 7 4v2"/>',Caisses:'<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M16 10h5v5h-5a2.5 2.5 0 0 1 0-5z"/>',Confirmations:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="m8 12 3 3 5-6"/>',Entreprises:'<path d="M3 21V5h12v16M15 10h6v11M7 9h4M7 13h4M7 17h4"/>',Historique:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 3"/>',Réglages:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',Commerce:'<path d="M3 10 5 4h14l2 6M4 10v11h16V10M3 10h18M9 21v-7h6v7"/>',Finance:'<path d="M3 20h18M5 16v-5M10 16V7M15 16V4M20 16V9"/>',Plus:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',Scanner:'<path d="M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6M3 12h18"/>'};
Object.assign(ICONS,{Personnel:'<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',Actualiser:'<path d="M20 7v5h-5M4 17v-5h5M5.3 8a7.5 7.5 0 0 1 12.4-2L20 9M4 15l2.3 3A7.5 7.5 0 0 0 18.7 16"/>',Achats:'<path d="M4 4h16v16H4zM8 8h8M12 11v6m-3-3h6"/>',Rapports:'<path d="M4 20V4h16v16zM7 16l4-5 3 2 3-5"/>',Outils:'<path d="m14 6 4-4 4 4-4 4-4-4ZM14 6 3 17l4 4L18 10"/>'});
const uiIcon=k=>'<svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(ICONS[k]||'')+'</svg>';
let menuGroup='';
const navPages=()=>NAV_GROUPS.flatMap(x=>x[1]);
const pageAllowed=p=>!['Achats','Caisses','Rapports','Confirmations','Historique'].includes(p)||owner()||(workspaceMode()!=='scoped'&&WORKSPACE_PAGES.has(p)&&workspaceOwner())||(p==='Confirmations'&&!!S.home?.pending_confirmations?.length);
function favoriteKey(){return 'spv2-favorites:'+S.home?.account_id+':'+S.e+':'+S.p;}
function favorites(){try{const v=JSON.parse(localStorage.getItem(favoriteKey())||'[]');return Array.isArray(v)?v.filter(p=>navPages().includes(p)&&pageAllowed(p)):[];}catch{return [];}}
function toggleFavorite(){const v=favorites(),next=v.includes(S.page)?v.filter(x=>x!==S.page):[...v,S.page];try{localStorage.setItem(favoriteKey(),JSON.stringify(next));navigation();updateFavoriteButton();}catch{notify('Préférences locales non enregistrées.',true);}}
function updateFavoriteButton(){const b=$('favorite-current');if(b){const on=favorites().includes(S.page);b.textContent=on?'★':'☆';b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',t('Favoris')+' · '+t(S.page));}}

document.addEventListener('click',e=>{if(e.target.closest('.exchange-trigger'))openExchangeCalculator();});
function openExchangeCalculator(){
 const d=document.createElement('dialog');d.className='exchange-calculator';const rate=Number(partner?.valuation?.rate||0);
 const tr=(fr,ar)=>S.lang==='ar'?ar:fr;
 d.innerHTML='<div class="exchange-head"><strong>'+tr('Calculatrice de change','حاسبة الصرف')+'</strong><button type="button" class="secondary" data-close aria-label="'+tr('Fermer','إغلاق')+'">×</button></div><label>'+tr('Taux DA/CAD (simulation)','سعر الصرف دج/دولار كندي')+'<input data-rate inputmode="decimal" type="text" value="'+(rate>0?esc(rate):'')+'"></label><label><span data-unit>CAD</span><input data-amount inputmode="decimal" type="text" value=""></label><button type="button" class="secondary" data-swap>⇅ CAD / DZD</button><div class="exchange-result"><small>'+tr('Montant converti','المبلغ المحول')+'</small><strong data-result>—</strong></div><p class="muted">'+tr('Simulation uniquement. Aucun changement des caisses ou du taux officiel.','محاكاة فقط دون تغيير الأرصدة أو سعر الصرف الرسمي.')+'</p>';
 let reverse=false;const el=s=>d.querySelector(s),parse=v=>Number(v.trim().replace(/\\s/g,'').replace(',','.'));function calc(){const raw=el('[data-amount]').value,amount=parse(raw),r=parse(el('[data-rate]').value),v=reverse?amount/r:amount*r;el('[data-unit]').textContent=reverse?'DZD':'CAD';el('[data-result]').textContent=raw.trim()&&Number.isFinite(v)&&amount>=0&&r>0?v.toLocaleString(S.lang==='ar'?'ar-DZ':'fr-CA',{maximumFractionDigits:2})+' '+(reverse?'CAD':'DZD'):'—';return v;}d.oninput=calc;el('[data-swap]').onclick=()=>{const v=calc();if(el('[data-amount]').value.trim()&&Number.isFinite(v)&&v>=0)el('[data-amount]').value=String(Math.round(v*100)/100);reverse=!reverse;calc();};el('[data-close]').onclick=()=>d.close();d.onclose=()=>d.remove();document.body.append(d);d.showModal();calc();
}
function closeMenu(){menuGroup='';$('nav-surface').classList.remove('open');$('menu-overlay').classList.add('hidden');$('nav-search').value='';$('mobile-bar').querySelectorAll('button[aria-expanded]').forEach(b=>b.setAttribute('aria-expanded','false'));document.body.classList.remove('menu-open');applyNavFilter();}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&S.session&&navigator.onLine&&['Accueil','Confirmations'].includes(S.page))render();});
function goPage(p){closeMenu();if(p==='Accueil'&&S.workspaceReturn){S.workspaceMode=S.workspaceReturn.mode;S.workspaceFilters=S.workspaceReturn.filters;S.workspaceReturn=null;}else if(p!=='Stock')S.workspaceReturn=null;if(p==='Stock'&&S.page!=='Stock'){S.stockFilter='';S.stockSearch='';S.stockDestination='';S.stockCategory='';S.stockStore='';S.stockGroupKey=null;S.stockGrouped=true;S.device='';S.pages.delete(pageKey('inventory'));tabState.set('Stock','Stocks');}S.page=p;render();window.scrollTo(0,0);}
function applyNavFilter(){const q=$('nav-search').value.trim().toLocaleLowerCase();$('nav').querySelectorAll('.nav-section').forEach(section=>{let group=section.dataset.group;section.querySelectorAll('button').forEach(b=>b.hidden=!!q&&!b.textContent.toLocaleLowerCase().includes(q));section.hidden=!!(menuGroup&&matchMedia('(max-width:760px)').matches&&menuGroup!=='Plus'&&group!==menuGroup)||![...section.querySelectorAll('button')].some(b=>!b.hidden);});}
function openMenu(group){menuGroup=group;$('nav-surface').classList.add('open');document.body.classList.add('menu-open');$('menu-overlay').classList.remove('hidden');$('mobile-menu-title').textContent=t(group||'Menu');$('nav-search').value='';applyNavFilter();$('mobile-bar').querySelectorAll('button[aria-expanded]').forEach(b=>b.setAttribute('aria-expanded',String(b.dataset.group===group)));$('menu-close').focus();}
function navigation(){
 const nav=$('nav'),fav=favorites();
 const favHtml=fav.length?'<div class="nav-section favorites" data-group="Favorites"><div class="nav-group">'+esc(t('Favoris'))+'</div>'+fav.map(p=>'<button type="button" data-page="'+p+'" aria-label="'+esc(t('Favoris')+' — '+t(p))+'">'+uiIcon(p)+esc(t(p))+'</button>').join('')+'</div>':'';
 nav.innerHTML=favHtml+NAV_GROUPS.map(([title,pages])=>'<div class="nav-section" data-group="'+title+'">'+(title?'<div class="nav-group">'+esc(t(title))+'</div>':'')+pages.filter(pageAllowed).map(p=>'<button data-page="'+p+'" type="button" '+(S.page===p?'aria-current="page"':'')+' class="'+(S.page===p?'active':'')+'">'+uiIcon(p)+'<span>'+esc(t(p))+(p==='Confirmations'&&S.home?.pending_confirmations?.length?' ('+S.home.pending_confirmations.reduce((n,x)=>n+Number(x.pending),0)+')':'')+'</span></button>').join('')+'</div>').join('');
 nav.querySelectorAll('button').forEach(b=>b.onclick=()=>goPage(b.dataset.page));applyNavFilter();
 const bar=$('mobile-bar'),group=NAV_GROUPS.find(x=>x[1].includes(S.page))?.[0]||'';
 bar.innerHTML=[['Accueil','Accueil',''],['Commerce','Commerce','Commerce'],['Scanner','Scanner',''],['Finance','Finance','Finance'],['Plus','Plus','Plus']].map(([p,label,g])=>'<button type="button" data-item="'+p+'" data-group="'+g+'" '+(g?'aria-expanded="false" aria-controls="nav-surface"':'')+' '+((p==='Accueil'&&!group||g&&g===group)?'class="selected" aria-current="true"':'')+'>'+uiIcon(p)+'<span>'+esc(t(label))+'</span></button>').join('');
 bar.querySelectorAll('button').forEach(b=>b.onclick=()=>{const p=b.dataset.item;if(p==='Scanner'){$('global-scan').click();return;}if(p==='Accueil'){goPage('Accueil');return;}if(menuGroup===b.dataset.group&&$('nav-surface').classList.contains('open'))closeMenu();else openMenu(b.dataset.group);});
}
$('nav-search').oninput=applyNavFilter;$('menu-close').onclick=closeMenu;$('menu-overlay').onclick=closeMenu;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('nav-surface').classList.contains('open'))closeMenu();});
matchMedia('(max-width:760px)').addEventListener('change',e=>{closeMenu();applyNavFilter();$('scope-panel').open=workspaceActive()||!e.matches;});

function renderDrafts(){let el=$('drafts');el.replaceChildren();if(!S.drafts.length)return;const b=document.createElement('button');b.textContent=t('Synchroniser')+' ('+S.drafts.length+')';b.disabled=!navigator.onLine;b.onclick=async()=>{b.disabled=true;try{while(S.drafts.length){let d=S.drafts[0];await rpc(d.op,d.d,d.k);if(S.vault)await S.vault.complete(d.k);const next=S.drafts.slice(1);if(S.vault)await S.vault.save(next);S.drafts=next;}S.data.clear();await render();notify('Brouillons synchronisés.');}catch(e){notify(e.message,true);}finally{renderDrafts();}};el.append(b);}
function emptyScope(){return '<p>'+esc(t('Choisir'))+' · '+esc(t('Entreprise'))+'</p>'}
function needPartner(){return '<p>'+esc(t('Choisir'))+' · '+esc(t('Partenariat'))+'</p>'}
const list=(op,extra={})=>read(op,{...context(),...extra});
const pageKey=op=>JSON.stringify([op,S.e,S.p,S.s]);
function cursor(op){const history=S.pages.get(pageKey(op))||[null];return history.at(-1);}
const paged=(op,extra={})=>list(op,{after:cursor(op),...extra});
function pager(op,rows){
 const history=S.pages.get(pageKey(op))||[null];
 return '<div class="actions">'+(history.length>1?btn('Précédent',()=>{S.pages.set(pageKey(op),history.slice(0,-1));}):'')+(rows.length===50?btn('Plus',()=>{S.pages.set(pageKey(op),[...history,rows.at(-1).id]);}):'')+'</div>';
}
const curOpts=['CAD','DZD','EUR','USD'].map(c=>option(c,c));
const partnerParties=()=>options(partner?.parties||[]);
const walletOpts=w=>w.map(x=>option(x.id,x.name+' ('+x.currency+')'));
function cashFor131(ws,cur,holder=S.e){const matches=ws.filter(w=>w.currency===cur&&(!w.enterprise_id||w.enterprise_id===holder));return matches.length===1?matches[0]:null;}
function fixedCash131(name,ws,cur,holder=S.e){const w=cashFor131(ws,cur,holder);return '<input type="hidden" name="'+esc(name)+'" value="'+esc(w?.id||'')+'" data-cash-currency="'+esc(cur||'')+'"><p class="muted">'+esc(w?t('Caisse automatique')+' · '+cur:t('Aucune caisse compatible.'))+'</p>';}
function autoCash131(ws,{name='wallet_id',currency='',country=false,party=false,holder=S.e,fieldName=''}={}){
 const list=ws.filter(w=>(!currency||w.currency===currency)&&(!w.enterprise_id||party||w.enterprise_id===holder));
 const curField=fieldName||('cash_currency_'+name);
 const choices=[...new Set(list.map(w=>w.currency))].sort();
 const holders=party?[...new Set(list.map(w=>w.enterprise_id).filter(Boolean))]:[];
 const names=id=>(typeof partner!=='undefined'?partner?.parties?.find(x=>x.id===id)?.name:null)||S.home?.enterprises?.find(x=>x.id===id)?.name||t('Titulaire');
 return '<div data-auto-cash data-holder="'+esc(holder)+'" data-party="'+(party?'1':'0')+'" data-currency="'+esc(currency)+'" data-country="'+(country?'1':'0')+'" data-field="'+esc(curField)+'">'+
 (!currency&&!country&&!fieldName?selectMarkup(curField,'Devise',choices.map(c=>option(c,c)),choices.length===1?choices[0]:''):'')+
 (holders.length>1?'<details><summary>'+esc(t('Autre titulaire si nécessaire'))+'</summary><label>'+esc(t('Titulaire réel de la caisse'))+'<select data-cash-holder><option value="">'+esc(t('Automatique'))+'</option>'+holders.map(id=>'<option value="'+esc(id)+'">'+esc(names(id))+'</option>').join('')+'</select></label></details>':'')+
 '<select name="'+esc(name)+'" data-cash-id hidden style="display:none" aria-hidden="true" tabindex="-1"><option value=""></option>'+list.map(w=>'<option value="'+esc(w.id)+'" data-currency="'+esc(w.currency)+'" data-holder="'+esc(w.enterprise_id||holder)+'">'+esc(w.currency+' · '+w.name)+'</option>').join('')+'</select><p class="muted" data-cash-note></p></div>';
}
function bindAutoCash131(){
 for(const box of document.querySelectorAll('[data-auto-cash]')){
  const f=box.closest('form'),target=box.querySelector('[data-cash-id]');if(!f)continue;
  const update=()=>{const holder=box.querySelector('[data-cash-holder]')?.value||(box.dataset.party==='1'?f.elements.party_id?.value:box.dataset.holder),cur=box.dataset.currency||(box.dataset.country==='1'?purchaseCurrency125(f.elements.purchase_country?.value):f.elements[box.dataset.field]?.value);const matches=[...target.options].filter(x=>x.value&&x.dataset.holder===holder&&x.dataset.currency===cur);target.value=matches.length===1?matches[0].value:'';box.querySelector('[data-cash-note]').textContent=target.value?t('Caisse automatique')+' · '+cur:cur?t('Aucune caisse compatible.') : '';};
  f.addEventListener('input',update);f.addEventListener('change',update);update();
 }
}
function cartCash131(st,ws){const cur=purchaseCurrency125(st.purchaseCountry),w=cashFor131(ws,cur);st.wallet=w?.id||'';st.fund=w?.id||'';return w;}
Object.assign(AR,{'Caisse automatique':'الصندوق تلقائي','Caisses automatiques':'الصناديق التلقائية','Titulaire du transfert':'صاحب التحويل','Autre titulaire si nécessaire':'صاحب آخر عند الحاجة','Titulaire réel de la caisse':'صاحب الصندوق الفعلي','Titulaire source':'صاحب المصدر','Titulaire destination':'صاحب الوجهة'});
const coin=(name,label,value='0',required=true)=>field(name,label,'text',value,required,'inputmode="decimal"');
function pageTable(title,headers,rows,extra=''){return section(title,table(headers,rows)+extra);}
const widgetDefaults={cash:true,monthly:true,reminders:true,shortcuts:true};
function layoutKey(){return 'spv2-layout:'+S.home?.account_id+':'+S.e+':'+S.p;}
function getLayout(){let raw={};try{raw=JSON.parse(localStorage.getItem(layoutKey())||'{}');}catch{}return Object.fromEntries(Object.entries(widgetDefaults).map(([k,v])=>[k,typeof raw?.[k]==='boolean'?raw[k]:v]));}
function setLayout(k,v){try{localStorage.setItem(layoutKey(),JSON.stringify({...getLayout(),[k]:v}));}catch{notify('Préférences locales non enregistrées.',true);}}
function globalApprovals(){const rows=S.home?.pending_confirmations||[];if(!rows.length)return '';return '<div class="section"><h2>'+esc(t('Confirmations à effectuer'))+'</h2><div class="action-list">'+rows.map(r=>'<button type="button" data-approval-open="'+esc(r.partnership_id)+'" data-acting-enterprise="'+esc(r.enterprise_id)+'"><span><strong>'+esc(r.partnership_name)+'</strong><small> · '+esc(r.enterprise_name)+'</small></span><strong>'+esc(r.pending)+' · '+esc(t('Ouvrir'))+'</strong></button>').join('')+'</div></div>';}
async function viewHome(){
 const current=S.home.enterprises.find(e=>e.id===S.e),prefs=getLayout(),mon=S.homeMonth||new Date().toISOString().slice(0,7);
 if(!S.e)return section('Activer les accès','<p>Ton compte est connecté, mais aucun magasin ne lui est encore associé. Si tu as reçu un code d’invitation ou de migration, utilise-le pour retrouver les données autorisées.</p>'+form('Accepter',field('code','Code'),(d,k)=>mutations('invite.accept',{code:d.code},k))+pageAction('Configurer une entreprise','Entreprises')+pageAction('Invitations','Réglages'));
 const safe=async fn=>{try{return await fn()}catch{return null}};
 // Scoped, bounded reads only; no polling or external services.
 const [wallets,report,notifications,items,lots,activities]=await Promise.all([
  owner()&&prefs.cash?safe(()=>list('wallets')):null,
  owner()&&partner&&prefs.monthly?safe(()=>list('reports.summary',{month:mon})):null,
  owner()&&partner&&prefs.reminders?safe(async()=>{const n=await read('notifications.get');return n.show_reminders?{n,r:await list('reminders')}:{n,r:null}}):null,
  (S.s||owner())&&pageAllowed('Stock')?safe(()=>list('stock.inventory',{search:'',status:'available',location:'',category:'',stock_store:null,group:null,after:null})):null,
  owner()&&partner?safe(()=>list('lots')):null,
  owner()?safe(()=>list('audit')):null
 ]);
 const rs=report?.closed?.snapshot||report;
 let tiles='';
 if(owner()&&prefs.cash){
  const sums=wallets?currencySums(wallets,'balance'):[];
  tiles+=(sums.length?sums.map(([cur,v])=>tile('Trésorerie '+cur,fmt(v,cur),'Caisses',wallets.length>=50?pageCount:'Solde actuel')).join(''):tile('Trésorerie',wallets?'—':'Indisponible','Caisses'));
 }
 if(rs&&prefs.monthly){
  tiles+=(rs.sales||[]).map(x=>tile('Ventes facturées '+x.currency,fmt(x.billed_minor,x.currency),'Ventes',mon)).join('');
  tiles+=(rs.paid||[]).map(x=>tile('Encaissements '+x.currency,fmt(x.paid_minor,x.currency),'Caisses',mon)).join('');
  tiles+=tile('Bénéfices des lots clôturés',fmt(rs.lot_profit_minor,'DZD'),'Rapports',mon);
 }

 if(lots)tiles+=tile('Lots en transit',countStatus(lots,'transit'),'Lots',pageCount);
 const quick=[['Ventes','Enregistrer une vente'],['Stock','Voir le stock'],['Lots','Suivre les lots'],...(owner()?[['Achats','Acheter'],['Caisses','Voir les caisses'],['Rapports','Voir le rapport']]:[])];
 const actions=prefs.shortcuts?'<div class="dashboard-quick">'+quick.filter(([p])=>pageAllowed(p)).map(([p,l])=>pageAction(l,p)).join('')+'</div>':'';
 const pending=partner?.status==='draft'?'<div class="attention-card"><span class="attention-icon">'+uiIcon('Confirmations')+'</span><div><strong>Contrat à confirmer</strong><p>Les opérations communes restent limitées jusqu’à validation.</p></div>'+pageAction('Ouvrir','Partenariats')+'</div>':'';
 let reminders='';
 if(notifications?.r){const {n,r}=notifications;reminders=section('Centre d’action','<div class="action-list">'+(n.show_approvals?'<button type="button" data-quick-page="Confirmations"><span>Confirmations en attente</span><strong>'+esc(r.approvals??0)+'</strong></button>':'')+(n.show_customers?'<button type="button" data-quick-page="Ventes"><span>Clients à échéance</span><strong>'+esc(r.customer_due?.length??0)+'</strong></button>':'')+(n.show_suppliers?'<button type="button" data-quick-page="Caisses"><span>Fournisseurs à échéance</span><strong>'+esc(r.supplier_due?.length??0)+'</strong></button>':'')+'</div>'+table(['Client / fournisseur','Échéance','Dette'],[...(n.show_customers?r.customer_due||[]:[]),...(n.show_suppliers?r.supplier_due||[]:[])].map(x=>[esc(x.name||x.supplier),esc(x.due_date),fmt(x.due_minor,x.currency)])));}
 else if(!notifications&&owner()&&partner&&prefs.reminders)reminders=section('Centre d’action','<p class="muted" role="status">'+esc(t('Rappels temporairement indisponibles. Actualise pour réessayer.'))+'</p>');
 const v=items?.valuation;
 const stock=items?'<div class="home-stock-summary stock-value">'+(items.financial&&v?'<small>'+esc(t('Valeur du stock au coût'))+'</small><strong>'+esc(v.stock_count?fmt(v.cost_dzd,'DZD'):'—')+'</strong><span>'+esc(v.stock_count?fmt(v.cost_cad,'CAD'):'—')+'</span>'+((v.missing_dzd||v.missing_cad)?'<small class="stock-value-warning">'+esc(t('Conversion incomplète : taux validé ou devise compatible manquant.'))+'</small>':''):'<small>'+esc(t('Inventaire'))+'</small>')+'<div class="home-stock-counts">'+[['Disponible','available'],['En transit','transit'],['Réservé','reserved']].map(([l,k])=>'<div><b>'+esc(stockNum(items.counts?.[k]))+'</b><small>'+esc(t(l))+'</small></div>').join('')+'</div>'+pageAction('Voir le stock','Stock')+'</div>':'';
 const logistics=lots?section('Logistique','<div class="activity-list">'+lots.slice(0,3).map(l=>'<button type="button" data-lot-open="'+esc(l.id)+'"><span><strong>'+esc(l.reference)+'</strong><small>'+esc(l.items)+' · '+esc(t('Produit'))+'</small></span>'+status(l.status)+'</button>').join('')+'</div>'+pageAction('Suivre les lots','Lots')):'';
 const activityLabels={
 'approval.vote':['Confirmation enregistrée','تم تسجيل التأكيد','Confirmations'],
 'approval.request':['Demande de validation','طلب تأكيد','Confirmations'],
 'wallet.create':['Nouvelle caisse créée','تم إنشاء صندوق جديد','Caisses'],
 'device.specs':['Fiche téléphone modifiée','تم تعديل بيانات الهاتف','Stock'],
 'sale.create':['Vente enregistrée','تم تسجيل عملية بيع','Ventes'],
 'purchase.create':['Achat enregistré','تم تسجيل عملية شراء','Achats'],
 'lot.create':['Lot créé','تم إنشاء دفعة','Lots'],
 'invite.accept':['Invitation acceptée','تم قبول الدعوة','Entreprises'],
 'invite.create':['Invitation créée','تم إنشاء دعوة','Entreprises']
 };
 const activity=activities?section('Activité récente','<div class="home-activity-list">'+(activities.length?'':'<p class="muted">'+esc(t('Aucune donnée'))+'</p>')+activities.slice(0,5).map(r=>{const meta=activityLabels[r.operation]||['Opération enregistrée','تم تسجيل عملية','Historique'];const actor=r.actor_name||r.actor_display_name||r.actor_email||'';return '<div class="home-activity-row"><span class="home-activity-icon">'+uiIcon(meta[2])+'</span><span class="home-activity-text"><strong>'+esc(meta[S.lang==='ar'?1:0])+'</strong><small>'+esc(date(r.created_at))+(actor?' · '+esc(actor):'')+'</small></span></div>';}).join('')+'</div>'+pageAction('Historique','Historique')):'';
 const workspaces=section('Espaces de travail',workspaceGroups(true));
 const customize='<details class="layout-settings"><summary>'+esc(t('Personnaliser'))+'</summary><div class="widget-options">'+Object.entries({cash:'Trésorerie',monthly:'Rapport mensuel',reminders:'Rappels',shortcuts:'Actions rapides'}).filter(([k])=>owner()||k==='shortcuts').map(([k,label])=>'<label class="inline-check"><input type="checkbox" data-widget="'+k+'" '+(prefs[k]?'checked':'')+'> '+esc(t(label))+'</label>').join('')+'</div></details>';
 const monthForm=owner()&&partner&&prefs.monthly?'<div class="home-month-filter">'+form('Consulter',field('month','Mois','month',mon),(d)=>{S.homeMonth=d.month;return null;})+'</div>':'';
 return '<div class="dashboard-greeting"><div><p class="eyebrow">'+esc(current?.name||t('Choisir'))+' · '+esc(partner?.name||t('Stock personnel'))+'</p><h2>'+esc(t('Bienvenue')+(S.profile?.first_name?', '+S.profile.first_name:''))+'</h2></div><div class="dashboard-rate"><small>'+esc(t('Taux moyen de valorisation'))+'</small><strong>'+esc(partner?.valuation?.rate?Number(partner.valuation.rate).toFixed(4).replace(/0+$/,'').replace(/\.$/,'')+' DA/CAD':'—')+'</strong></div></div>'+pending+'<div class="dashboard-overview"><div class="dashboard-overview-head"><h2>Vue d’ensemble</h2>'+monthForm+'</div>' +hub(tiles)+stock+'</div>'+actions+'<div class="dashboard-columns">'+reminders+logistics+activity+'</div>'+workspaces+customize;
}
async function viewEnterprises(){
 const profile=await read('account.profile');S.profile=profile;
 let html=profile.owner_allowed?section('Créer',form('Créer',field('name','Nom'),(d,k)=>mutations('enterprise.create',d,k))):section('Accès propriétaire','<p>Inscription privée. Demande l’autorisation de créer une entreprise ou utilise un code partenaire correspondant à ton courriel vérifié.</p><p>'+esc(profile.access_status||'not_requested')+'</p>'+btn('Demander un accès',()=>mutations('account.access.request',{},crypto.randomUUID()))+form('Créer avec invitation',field('name','Nom')+field('invitation_code','Code'),(d,k)=>mutations('enterprise.create',d,k)));
 if(!S.e)return html;
 moduleSummary=hub(tile('Entreprises',S.home.enterprises.length,'Entreprises')+tile('Magasins affichés',stores.length,'Stock')+tile('Rôle',owner()?'Propriétaire':'Employé','Réglages'),owner()?tabAction('Gérer équipe','Équipe et droits','Entreprises'):'');
 html+=pageTable('Magasin',['Nom','Pays'],stores.map(s=>[esc(s.name),esc(s.country)]));
 if(owner()){
  html+=section('Magasin',form('Ajouter',field('name','Nom')+field('country','Pays','text','DZ',true,'maxlength="2"'),(d,k)=>mutations('store.create',{enterprise_id:S.e,...d},k)));
  html+=section('Inviter',form('Inviter',field('email','Courriel','email'),(d,k)=>mutations('invite.create',{enterprise_id:S.e,kind:'employee',...d},k)));
  try{html+=sentInvitationSection(await read('invitations.sent',{enterprise_id:S.e}));}catch{html+=section('Invitations envoyées','<p class="muted">Codes temporairement indisponibles. Actualise pour réessayer.</p>');}
  const team=await read('team',{enterprise_id:S.e});
  html+=pageTable('Équipe',['Courriel','Statut','Permission'],team.map(x=>[esc(x.email),esc(x.revoked_at?'Révoqué':x.role),x.role==='employee'&&!x.revoked_at?btn('Révoquer',()=>mutations('employee.revoke',{enterprise_id:S.e,account_id:x.account_id},crypto.randomUUID()),'danger'):'—']));
  if(stores.length)html+=section('Modifier les permissions',form('Enregistrer',selectMarkup('account_id','Équipe',team.filter(x=>x.role==='employee'&&!x.revoked_at).map(x=>option(x.account_id,x.email)))+selectMarkup('store_id','Magasin',options(stores))+'<label class="full">Stock / Ventes / Réception / Clients / Consultation<input name="perms" placeholder="stock,sale,receive,customers,lookup"></label>',(d,k)=>mutations('employee.permissions',{enterprise_id:S.e,account_id:d.account_id,store_id:d.store_id,permissions:d.perms.split(',').map(x=>x.trim()).filter(Boolean)},k)));
 }
 return html;
}
function sentInvitationSection(rows){
 const labels={pending:'En attente',accepted:'Invitation acceptée',expired:'Invitation expirée',blocked:'Contrat déjà proposé'};
 return section('Invitations envoyées',rows.length?rows.map(x=>'<div class="invitation-card"><strong>'+esc(x.email)+'</strong><p class="muted">'+esc(t(labels[x.status]||x.status))+' · '+esc(date(x.expires_at))+'</p>'+(x.code?'<label>'+esc(t('Code'))+'<input class="invitation-code" readonly value="'+esc(x.code)+'" dir="ltr"></label><button type="button" class="secondary" data-copy-invite="'+esc(x.code)+'">'+esc(t('Copier le code'))+'</button>':'')+'</div>').join(''):'<p class="muted">Aucun code généré pour cet espace.</p>');
}
function partnerDirectory(){
 const all=S.home.partnerships||[],q=String(S.partnerSearch||'').trim().toLowerCase(),filter=S.partnerStatus||'all';
 const visible=all.filter(p=>(filter==='all'||p.status===filter)&&[partnerLabel(p),p.name,...(p.parties||[]).map(x=>x.name)].join(' ').toLowerCase().includes(q));
 const counts='<div class="partner-capital-hero partner-directory-hero"><small>'+esc(t('Mes partenariats'))+'</small><div class="lot-v3-counts">'+[['Total',all.length],['Actifs',countStatus(all,'active')],['Brouillons',countStatus(all,'draft')]].map(([label,n])=>'<div><strong>'+esc(n)+'</strong><span>'+esc(t(label))+'</span></div>').join('')+'</div></div>';
 const filters='<div class="partner-directory-filters">'+form('Rechercher',field('search','Nom','text',S.partnerSearch||'',false)+selectMarkup('status','Statut',[option('all','Tous'),...Array.from(new Set(all.map(p=>p.status))).map(v=>option(v,t(statusMap[v]||v)))],filter),d=>{S.partnerSearch=d.search;S.partnerStatus=d.status;return null;})+btn('Réinitialiser',()=>{S.partnerSearch='';S.partnerStatus='all';})+'</div>';
 const cards=visible.map(p=>{const sides=S.home.enterprises.filter(e=>actingIds(p).includes(e.id));return '<article class="lot-v3-card partner-directory-card"><div class="lot-v3-head"><span class="tile-icon">'+uiIcon('Partenariats')+'</span><div class="lot-v3-title"><strong>'+esc(partnerLabel(p))+'</strong><small>'+esc(p.currency||'—')+'</small></div>'+status(p.status)+'</div><div class="lot-lines">'+(p.parties?.length===1?'<div class="lot-line"><span>'+esc(t('Parties'))+'</span><strong>'+esc(p.parties[0].name)+'</strong></div>':'')+(p.active_version?'<div class="lot-line"><span>'+esc(t('Contrat actif'))+'</span><strong>V'+esc(p.active_version)+'</strong></div>':'')+'</div><div class="deal-sides">'+sides.map(e=>'<button type="button" class="'+(S.p===p.id&&S.e===e.id?'':'secondary')+'" data-partner-open="'+esc(p.id)+'" data-acting-enterprise="'+esc(e.id)+'">'+esc((S.p===p.id&&S.e===e.id?t('Espace actuel'):t('Ouvrir côté'))+' · '+enterpriseLabel(e))+'</button>').join('')+'</div></article>';}).join('');
 return counts+filters+'<p class="muted">'+esc(visible.length)+' / '+esc(all.length)+'</p><div class="lot-v3-list">'+(cards||'<p class="muted">'+esc(t('Aucun partenariat actif.'))+'</p>')+'</div>';
}
function workspaceGroups(includePersonal=false){
 const deals=S.home.partnerships,active=deals.filter(p=>p.status==='active'),drafts=deals.filter(p=>p.status==='draft'),other=deals.filter(p=>!['active','draft'].includes(p.status));
 function dealCard(p){const ids=actingIds(p),sides=S.home.enterprises.filter(e=>ids.includes(e.id));return '<article class="deal-card '+(S.p===p.id?'selected-space':'')+'"><div class="deal-head"><span class="tile-icon">'+uiIcon('Partenariats')+'</span><div><strong>'+esc(partnerLabel(p))+'</strong><small>'+esc(p.currency)+' · '+esc(t(statusMap[p.status]||p.status))+'</small></div></div><div class="deal-sides">'+sides.map(e=>'<button type="button" class="'+(S.p===p.id&&S.e===e.id?'':'secondary')+'" data-partner-open="'+esc(p.id)+'" data-acting-enterprise="'+esc(e.id)+'">'+esc((S.p===p.id&&S.e===e.id?t('Espace actuel'):t('Ouvrir côté'))+' · '+enterpriseLabel(e))+'</button>').join('')+'</div></article>';}
 const personal=S.home.enterprises.map(e=>'<button class="workspace-card" type="button" data-enterprise-open="'+esc(e.id)+'">'+uiIcon('Entreprises')+'<span><strong>'+esc(enterpriseLabel(e))+'</strong><small>'+esc(t('Stock personnel'))+'</small></span></button>').join('');
 return '<div class="workspace-list"><h3>'+esc(t('Partenariats actifs'))+'</h3>'+(active.length?active.map(dealCard).join(''):'<p class="muted">Aucun partenariat actif.</p>')+(drafts.length?details('Brouillons ('+drafts.length+')','<div class="workspace-list">'+drafts.map(dealCard).join('')+'</div>'):'')+(other.length?details('Partenariats clôturés ('+other.length+')','<div class="workspace-list">'+other.map(dealCard).join('')+'</div>'):'')+(includePersonal?details('Entreprises et stock personnel ('+S.home.enterprises.length+')','<div class="workspace-grid">'+personal+'</div>'):'')+'</div>';
}
function fundingCards(f){
 const rows=f?.parties||[];return '<div class="funding-grid">'+partner.parties.map(p=>{const amounts=rows.filter(x=>x.party_id===p.id);return '<article class="funding-card"><div class="deal-head"><span class="tile-icon">'+uiIcon('Partenariats')+'</span><div><strong>'+esc(p.name)+'</strong><small>'+esc(p.id===S.e?t('Tu agis pour cette partie'):t('Autre partie du contrat'))+'</small></div></div>'+ '<div class="funding-summary">'+amounts.map(x=>{const total=rows.filter(y=>y.currency===x.currency).reduce((n,y)=>n+BigInt(y.capital_minor||0),0n),capital=BigInt(x.capital_minor||0),pct=total>0n&&capital>=0n&&capital<=total?Number(capital*10000n/total)/100:null;return '<div class="funding-summary-currency"><small>'+esc(t('Capital restant confirmé'))+' · '+esc(x.currency)+'</small><strong>'+esc(fmt(x.capital_minor,x.currency))+'</strong>'+(pct!==null?'<progress max="100" value="'+pct+'"></progress><small>'+pct.toLocaleString(S.lang==='ar'?'ar-DZ':'fr-CA')+' % · '+esc(t('Part du capital'))+'</small>':'')+'<div class="funding-summary-line"><span>'+esc(t('Avances à rembourser'))+'</span><b>'+esc(fmt(x.advance_due_minor,x.currency))+'</b></div>'+(x.profit_minor!=null?'<div class="funding-summary-line"><span>'+esc(t('Droit net sur bénéfices / pertes'))+'</span><b>'+esc(fmt(x.profit_minor,x.currency))+'</b></div>':'')+'</div>';}).join('')+'</div><details class="funding-expand"><summary>'+esc(t('Voir tous les détails'))+'</summary>'+amounts.map(x=>'<div class="funding-currency"><h4>'+esc(x.currency)+'</h4><dl><div class="funding-primary"><dt>'+esc(t('Mise de fonds versée'))+'</dt><dd>'+esc(fmt(x.paid_capital_minor,x.currency))+'</dd></div>'+(BigInt(x.converted_capital_minor||0)!==0n?'<div><dt>'+esc(t('Capital converti (net)'))+'</dt><dd>'+esc(fmt(x.converted_capital_minor,x.currency))+'</dd></div>':'')+'<div><dt>'+esc(t('Apport marchandises'))+'</dt><dd>'+esc(fmt(x.goods_minor,x.currency))+'</dd></div><div><dt>'+esc(t('Bénéfices réinvestis'))+'</dt><dd>'+esc(fmt(x.reinvested_minor,x.currency))+'</dd></div><div><dt>'+esc(t('Capital retiré'))+'</dt><dd>'+esc(fmt(x.withdrawn_capital_minor,x.currency))+'</dd></div><div><dt>'+esc(t('Capital restant (hors retraits réservés)'))+'</dt><dd>'+esc(fmt(x.capital_minor,x.currency))+'</dd></div><div class="funding-advance"><dt>'+esc(t('Avances à rembourser'))+'</dt><dd>'+esc(fmt(x.advance_due_minor,x.currency))+'</dd></div>'+(x.profit_minor!=null?'<div><dt>'+esc(t('Droit net sur bénéfices / pertes'))+'</dt><dd>'+esc(fmt(x.profit_minor,x.currency))+'</dd></div>':'')+'</dl></div>').join('')+'</details></article>';}).join('')+'</div><p class="hub-note">Montants confirmés uniquement. Le capital est un droit comptable, pas un solde disponible en caisse. Les avances sont des dettes séparées ; les bénéfices non clôturés ne sont pas acquis.</p>';
}
function merchantEnterprises(){return S.home.enterprises.filter(e=>e.role==='owner'&&Number(e.store_count??(e.id===S.e?stores.length:0))>0);}
function contractTerms(c){const terms=c?.terms||{};return '<div class="contract-terms">'+metric('Confirmations financières requises',terms.approval_count??'—')+metric('Contrat des lots',t(terms.stock_policy==='apply_remaining'?'Appliquer aux lots non vendus':'Conserver les contrats des lots existants'))+'</div><div class="contract-notes"><h3>'+esc(t('Conditions commerciales'))+'</h3>'+(terms.commercial_notes?'<p class="contract-note-text">'+esc(terms.commercial_notes)+'</p>':'<p class="muted">'+esc(t('Aucune condition supplémentaire enregistrée.'))+'</p>')+'</div>';}
function contractShares(c){return '<div class="contract-share-list">'+(c?.shares||[]).map(x=>{const profit=Number(x.profit_bps)/100,loss=Number(x.loss_bps)/100;const bar=(label,n)=>'<div class="lot-v3-progress"><span>'+esc(t(label))+'</span><strong>'+esc(n)+' %</strong></div><progress max="100" value="'+esc(Math.max(0,Math.min(100,n)))+'" aria-label="'+esc(t(label))+'"></progress>';return '<article class="lot-v3-card"><div class="lot-v3-head"><div class="lot-v3-title"><strong>'+esc(partner.parties.find(p=>p.id===x.enterprise_id)?.name||'—')+'</strong></div>'+ (x.approved?status('applied'):status('pending'))+'</div>'+bar('Bénéfices %',profit)+bar('Pertes %',loss)+'</article>';}).join('')+'</div>';}
function contractEdit(base){
 const n=partner.parties.length;
 const val=(p,key)=>{const old=base?.shares?.find(s=>s.enterprise_id===p.id);return old?String(old[key]/100):n===2?'50':'';};
 const fields=partner.parties.map((p,i)=>'<div class="full"><strong>'+esc(p.name)+'</strong></div>'+field('profit'+i,'Bénéfices %','number',val(p,'profit_bps'),true,'min="0" max="100" step="0.01"')+field('loss'+i,'Pertes %','number',val(p,'loss_bps'),true,'min="0" max="100" step="0.01"')).join('');
 return form('Proposer',fields+field('threshold','Confirmations financières requises','number',base?.terms?.approval_count??n,true,'min="2" max="'+n+'"')+selectMarkup('stock_policy','Stock',[option('keep',t('Conserver les contrats des lots existants')),option('apply_remaining',t('Appliquer aux lots non vendus'))],base?.terms?.stock_policy||'keep')+'<label class="full">'+esc(t('Conditions commerciales'))+'<textarea name="commercial_notes" maxlength="4000" rows="4" placeholder="'+esc(t('Achats locaux, dépenses communes, transport, conditions particulières…'))+'">'+esc(base?.terms?.commercial_notes||'')+'</textarea></label><p class="muted full">'+esc(t('Ces conditions sont enregistrées dans le contrat. Le texte libre ne déclenche pas de règles automatiques. Le contrat actuel reste en vigueur jusqu’à l’accord de toutes les parties.'))+'</p>',(d,k)=>{
  const shares=partner.parties.map((x,i)=>({enterprise_id:x.id,profit_bps:Math.round(Number(d['profit'+i])*100),loss_bps:Math.round(Number(d['loss'+i])*100)}));
  if(shares.reduce((a,x)=>a+x.profit_bps,0)!==10000||shares.reduce((a,x)=>a+x.loss_bps,0)!==10000)throw Error(t('Les bénéfices et les pertes doivent chacun totaliser 100 %.'));
  return mutations('contract.propose',{partnership_id:S.p,terms:{...base?.terms,approval_count:Number(d.threshold),stock_policy:d.stock_policy,commercial_notes:d.commercial_notes.trim()},shares},k);
 });
}
function partnershipOverview(f){
 const st=partner.stock||{},wallets=f?.wallets||[];
 const stock='<div class="mini-stats">'+[['Fiches de stock',st.total],['Disponible',st.available],['Vendu',st.sold],['En transit',st.transit]].map(([l,v])=>'<div><span>'+esc(t(l))+'</span><strong>'+esc(v??'—')+'</strong></div>').join('')+'</div>';
 const balances=currencySums(wallets,'balance').map(([cur,v])=>metric('Solde '+cur,fmt(v,cur))).join('');
 const sales=(partner.sales||[]).map(x=>metric('Ventes encaissées',fmt(x.paid_minor,x.currency))+metric('Créances clients',fmt(x.receivable_minor,x.currency))).join('');
 const debts=(partner.supplier_debts||[]).map(x=>metric('Dettes fournisseurs',fmt(x.due_minor,x.currency))).join('');
 const capitalRows=f?.parties||[];
 const capital=currencySums(capitalRows,'capital_minor').map(([cur,v])=>'<div class="partner-capital-value">'+esc(fmt(v,cur))+'</div>').join('');
 const hero='<div class="partner-capital-hero"><small>'+esc(t('Capital restant confirmé'))+'</small>'+(capital||'<div class="partner-capital-value">—</div>')+'<div class="partner-capital-parties">'+partner.parties.map(p=>'<div><strong>'+esc(p.name)+'</strong>'+capitalRows.filter(x=>x.party_id===p.id).map(x=>'<span>'+esc(fmt(x.capital_minor,x.currency))+'</span>').join('')+'</div>').join('')+'</div></div>';
 const rights=capitalRows.filter(x=>x.profit_minor!=null);
 const profits=currencySums(rights,'profit_minor').map(([cur,v])=>metric('Droits nets sur bénéfices / pertes',fmt(v,cur))).join('');
 const individual=rights.map(x=>metric((partner.parties.find(p=>p.id===x.party_id)?.name||'—')+' · '+t('Droit net sur bénéfices / pertes'),fmt(x.profit_minor,x.currency))).join('');
 const ownStores=stores.map(s=>'<div class="partner-store-line"><strong>'+esc(s.name)+'</strong><span>'+esc(s.country||'')+'</span></div>').join('');
 return hero+stock+'<div class="grid">'+profits+individual+balances+sales+debts+'</div><div class="partner-overview-extra"><h3>'+esc(t('Confirmations'))+'</h3>'+metric('Opérations financières en attente',f?.pending??'—')+pageAction('Voir les confirmations','Confirmations')+'<h3>'+esc(t('Magasins'))+' · '+esc(S.home.enterprises.find(e=>e.id===S.e)?.name||'')+'</h3>'+(ownStores||'<p class="muted">—</p>')+'<div class="hub-actions">'+pageAction('Voir les finances','Caisses')+pageAction('Voir les lots','Lots')+pageAction('Voir le stock','Stock')+'</div></div>';
}
async function viewPartners(){
 const merchants=merchantEnterprises();
 const create=merchants.length?section('Créer','<p class="muted">'+esc(t('1. Choisis le magasin et crée le partenariat. 2. Invite le partenaire. 3. Propose le contrat après son acceptation.'))+'</p>'+form('Créer',selectMarkup('enterprise_id','Magasin',merchants.map(e=>option(e.id,enterpriseLabel(e))),merchants.some(e=>e.id===S.e)?S.e:merchants.length===1?merchants[0].id:'')+field('name','Nom')+selectMarkup('currency','Devise',curOpts,'CAD'),async(d,k)=>{const r=await mutations('partnership.create',d,k);if(r?.id){S.e=d.enterprise_id;S.s='';S.p=r.id;S.lot='';tabState.set('Partenariats','Invitations');}return r;})):'';
 if(!partner){moduleSummary=hub(tile('Partenariats',S.home.partnerships.length,'Partenariats')+tile('Actifs',countStatus(S.home.partnerships,'active'),'Confirmations')+tile('Brouillons',countStatus(S.home.partnerships,'draft'),'Historique'));return section('Partenariats',partnerDirectory())+create;}
 const contracts=partner.contracts||[],active=contracts.find(c=>c.version===partner.active_version),latest=contracts[0],pending=latest&&latest.version!==partner.active_version?latest:null,canInvite=partner.can_invite??(owner()&&stores.length>0);
 const f=partner.status==='active'&&owner()?await list('finance.overview'):null;
 moduleSummary=hub(tile('Contrat',partner.active_version?'V'+partner.active_version:t(statusMap[partner.status]||partner.status),'Confirmations')+tile('Devise',partner.currency,'Caisses')+tile('Taux moyen de valorisation',partner.valuation?.rate?Number(partner.valuation.rate).toLocaleString('fr-CA',{maximumFractionDigits:4})+' DA/CAD':'—','Caisses'),tabAction('Mes partenariats','Mes partenariats','Partenariats')+(merchants.length?tabAction('Nouveau partenariat','Nouveau partenariat','Partenariats'):''));
 let html=section('Partenariat','<div class="deal-head"><div><h3>'+esc(partnerLabel(partner))+'</h3><p class="muted">'+esc(t('Tu agis pour'))+' '+esc(S.home.enterprises.find(e=>e.id===S.e)?.name)+'</p></div>'+status(partner.status)+'</div>'+(active?'<p class="partner-contract-brief">'+esc(t('Contrat'))+' V'+esc(active.version)+' · '+active.shares.map(x=>esc(partner.parties.find(p=>p.id===x.enterprise_id)?.name)+' '+esc(x.profit_bps/100)+' %').join(' / ')+'</p>':table(['Parties'],partner.parties.map(e=>[esc(e.name)])))+(f?partnershipOverview(f):'<p class="muted">'+esc(t('Les finances communes deviennent disponibles après activation du contrat.'))+'</p>')+(pending?'<div class="attention-card"><div><strong>'+esc(t('Nouveau contrat à confirmer'))+' · V'+esc(pending.version)+'</strong></div>'+tabAction('Voir le contrat','Contrats','Partenariats')+'</div>':''));
 if(f){const totals=currencySums(f.parties||[],'capital_minor').map(([cur,v])=>metric('Capital restant confirmé',fmt(v,cur))).join('');const cash=currencySums(f.wallets||[],'balance').map(([cur,v])=>metric('Solde des caisses',fmt(v,cur))).join('');html+=section('Mises de fonds','<div class="partner-finance-center"><div class="partner-capital-hero"><small>'+esc(t('Situation financière'))+'</small><div class="partner-capital-parties">'+totals+cash+'</div></div><div class="partner-finance-actions">'+btn('Apports',()=>{tabState.set('Caisses','Mises de fonds');goPage('Caisses');})+btn('Transferts et taux',()=>{tabState.set('Caisses','Change');goPage('Caisses');})+btn('Retraits et réinvestissements',()=>{tabState.set('Caisses','Capital et bénéfices');goPage('Caisses');})+btn('Dépenses et dettes',()=>{tabState.set('Caisses','Dépenses et dettes');goPage('Caisses');})+pageAction('Historique','Historique')+pageAction('Confirmations','Confirmations')+'</div><h3>'+esc(t('Situation individuelle'))+'</h3>'+fundingCards(f)+'</div>');}
 html+=section('Changer de partenariat',partnerDirectory());
 if(owner()&&partner.parties.some(x=>x.id===S.e)){
  const mayInvite=canInvite&&partner.status==='draft'&&!contracts.length;
  html+=section('Inviter un partenaire',mayInvite?'<p>'+esc(t('Le partenaire doit utiliser le même courriel vérifié et saisir le code dans Réglages → Invitations.'))+'</p>'+form('Générer le code',field('email','Courriel','email'),(d,k)=>mutations('invite.create',{enterprise_id:S.e,partnership_id:S.p,kind:'partner',...d},k)):!canInvite?'<p class="muted">'+esc(t('Seul le propriétaire du magasin peut inviter un partenaire.'))+'</p>':'<p class="muted">'+esc(t('Ce contrat a déjà été proposé ou activé. Pour inviter un partenaire indépendant, crée un nouveau partenariat.'))+'</p>');
  if(canInvite){try{const sent=await read('invitations.sent',{enterprise_id:S.e,partnership_id:S.p});html+=sentInvitationSection(sent);}catch{html+=section('Invitations envoyées','<p class="muted">'+esc(t('Codes temporairement indisponibles. Actualise pour réessayer.'))+'</p>');}}
 }
 if(active)html+=section('Contrat actif','<div class="toolbar"><strong>V'+esc(active.version)+'</strong>'+status('active')+'</div>'+contractShares(active)+contractTerms(active));
 if(pending){
  const ownApproval=pending.shares?.find(x=>x.enterprise_id===S.e),signedOther=pending.shares?.some(x=>x.enterprise_id!==S.e&&x.signed_by_me);
  html+=section('Contrat à confirmer','<div class="toolbar"><strong>V'+esc(pending.version)+'</strong>'+status('pending')+'</div>'+contractShares(pending)+contractTerms(pending)+(owner()&&!ownApproval?.approved&&!signedOther?btn('Approuver',()=>mutations('contract.approve',{partnership_id:S.p,enterprise_id:S.e,version:pending.version},crypto.randomUUID())):'<p class="muted">'+esc(t(signedOther?'Une autre personne propriétaire doit confirmer pour cette partie.':'Confirmation enregistrée ou indisponible pour ce rôle.'))+'</p>'));
 }
 if(partner.parties.length>=2&&owner()&&['draft','active'].includes(partner.status))html+=section('Contrats',details(active?'Proposer une modification':'Proposer le premier contrat',contractEdit(pending||active)));
 else if(partner.parties.length<2)html+=section('Contrats','<p class="muted">'+esc(t('Attends que le partenaire accepte son invitation avant de proposer le contrat.'))+'</p>');
 html+=section('Confirmations du partenariat','<div class="grid">'+metric('Opérations financières en attente',f?.pending??'—')+metric('Contrat en attente',pending?'V'+pending.version:t('Aucun'))+'</div>'+(pending?tabAction('Confirmer le contrat','Contrats','Confirmations'):'')+(f?pageAction('Voir les confirmations','Confirmations'):''));
 const history=contracts.filter(c=>c.version!==active?.version&&c.version!==pending?.version);
 html+=section('Historique des contrats',(history.length?history.map(c=>details('V'+c.version+' · '+t('Ancienne version'),contractShares(c)+contractTerms(c)+(c.terms?.initial_indicative_rate?metric('Taux initial indicatif',String(c.terms.initial_indicative_rate)+' DA/CAD'):''))).join(''):'<p class="muted">'+esc(t('Aucune ancienne version.'))+'</p>')+((partner.contract_count||0)>contracts.length?'<p class="muted">'+esc(t('Les 50 versions les plus récentes sont affichées, ainsi que la version active.'))+'</p>':'')+(owner()?pageAction('Historique des opérations','Historique'):''));
 return html+create;
}
Object.assign(AR,{'Préparation d’achat':'تحضير الشراء','Acheté':'تم الشراء','Réception partielle':'استلام جزئي','Préparer un achat':'تحضير شراء','Reprendre':'متابعة','Réceptionner':'استلام','Créer le magasin de réception':'إنشاء متجر الاستلام','Ouvrir le destinataire':'فتح حساب المستلم','À expédier':'جاهز للشحن','Préparer l’envoi':'تحضير الشحنة','Demander un envoi':'طلب شحنة','Suivre':'تتبع','En préparation':'قيد التحضير','Vérifier la demande':'مراجعة الطلب','Reprendre la préparation':'متابعة التحضير','Expéditions':'الشحنات','Enregistrement…':'جار الحفظ…'});
function stage127(l,p){
 if(!p||['closed','closing'].includes(l.status))return l.status;
 const phases=p.trips.map(x=>x.phase);
 if(phases.includes('partial')||phases.includes('transit')&&phases.includes('received'))return 'partial';
 if(phases.includes('transit'))return 'transit';
 if(phases.includes('packing'))return 'packing';
 if(phases.includes('request'))return 'request';
 if(l.status==='draft'&&phases.includes('received'))return 'partial';
 return l.status==='draft'&&+l.items?'purchased':l.status;
}
const labels127={purchased:'Acheté',request:'Demande du magasin',packing:'En préparation',transit:'En transit',partial:'Réception partielle',received:'Reçu'};
function shipPanel127(l,p,personal=false){
 if(!p)return '';
 const sender=p.source===S.e,parts=p.trips.map(x=>{
  const receiving=x.receiver&&['transit','partial'].includes(x.phase);
  const action=receiving?'Réceptionner':sender&&x.phase==='request'?'Vérifier la demande':sender&&x.phase==='packing'?'Reprendre la préparation':'Suivre';
  return '<div class="route127"><span><b>'+esc(x.name)+'</b> · '+esc(t(labels127[x.phase]))+'<small>EXP-'+esc(x.id.slice(0,8))+' · '+x.received+' / '+x.n+' '+esc(t('Reçus'))+'</small></span>'+btn(action,()=>shipping97({id:x.id}),receiving?'primary':'secondary',true)+'</div>';
 });
 if(!personal&&l.status==='draft'&&p.waiting){
  parts.push('<div class="route127"><strong>'+esc(t('À expédier'))+' · '+p.waiting+'</strong>'+(p.ready?'<button type="button" data-shipment="'+esc(l.id)+'">'+esc(t(sender?'Préparer l’envoi':'Demander un envoi'))+'</button>':esc(t('Le destinataire doit configurer un magasin en Algérie.')))+'</div>');
 }
 return parts.length?'<div class="track127">'+parts.join('')+'</div>':'';
}
async function drafts127(){
 const rows=await list('purchase.session.list');
 const open=r=>{if(r?.owned){S.s=r.store_id||'';S.noStore=!S.s;}S.resume127=r?.id||'';tabState.set('Achats','Achat par lot');goPage('Achats');};
 return '<div class="track127"><div class="route127"><strong>'+esc(t('Préparation d’achat'))+'</strong>'+btn('Préparer un achat',()=>open(),'primary',true)+'</div>'+rows.filter(r=>r.status==='draft').map(r=>'<div class="route127"><span>'+esc(r.supplier||r.source||t('Mon brouillon'))+'<small>'+esc(date(r.updated_at))+'</small></span>'+btn(r.owned?'Reprendre':'Suivre',()=>open(r),'secondary',true)+'</div>').join('')+'</div>';
}
function setupStore127(dest,lotId,dz=false){
 const scope=cartScope();
 return '<div class="track127"><strong>'+esc(t('Aucun magasin de réception disponible dans cette entreprise.'))+'</strong>'+form('Créer le magasin de réception',field('name','Nom')+selectMarkup('country','Pays',dz?[option('DZ','Algérie')]:[option('DZ','Algérie'),option('CA','Canada')],dz?'DZ':''),async(d,k)=>{
  if(cartScope()!==scope||S.e!==dest||S.lot!==lotId||!owner()||!d.name.trim())throw Error(t('Vérifie le magasin et le destinataire.'));
  if(!confirm(t('Créer le magasin de réception')+' · '+d.name+' ('+d.country+') ?'))return null;
  const r=await mutations('store.create',{enterprise_id:dest,name:d.name.trim(),country:d.country},k);
  if(r?.id&&cartScope()===scope){S.s=r.id;S.noStore=false;}return r;
 })+'</div>';
}
function bindReceipts127(){
 const box=$('main').querySelector('[data-receipt127]');if(!box)return;
 const inputs=[...box.closest('form').querySelectorAll('input[name=receive]')];
 const count=()=>box.querySelector('output').textContent=inputs.filter(i=>i.checked).length+' / '+inputs.length;
 const add=code=>{
  const matches=inputs.filter(i=>[i.dataset.imei,i.dataset.alt,i.dataset.serial].some(x=>x&&x===code.trim()));
  if(!box.isConnected||matches.length!==1||matches[0].checked)throw Error(t('IMEI inattendu ou déjà scanné'));
  matches[0].checked=true;count();return box.querySelector('output').textContent;
 };
 const manual=box.querySelector('input');
 box.querySelector('[data-camera]').onclick=async()=>{try{await scanCode({imeiOnly:true,each:add});}catch(e){notify(e.message,true);}};
 box.querySelector('[data-add]').onclick=()=>{try{add(manual.value);manual.value='';manual.focus();}catch(e){notify(e.message,true);}};
 manual.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();box.querySelector('[data-add]').click();}};
 for(const i of inputs)i.onchange=count;
 count();
}
const receipt127=()=>'<div class="full track127" data-receipt127><div class="journey97-fast"><button type="button" data-camera>'+esc(t('Scanner'))+'</button><input placeholder="IMEI" inputmode="numeric"><button type="button" data-add>+</button></div><output aria-live="polite"></output></div>';
Object.assign(statusMap,labels127);
async function viewLots(){
 if(!S.p&&owner())return viewPersonalLots125();
 if(!owner()&&S.p&&S.s){
 const lots=await list('receive.lots');let html=pageTable('Réceptionner',['Lot','Restants',''],lots.map(x=>[esc(x.reference),esc(x.remaining),btn('Choisir',()=>{S.lot=x.id;})]));
 if(S.lot&&lots.some(x=>x.id===S.lot)){
 const items=await list('receive.items',{lot_id:S.lot}),ctx=context(),lot=S.lot;
 html+=section('Réceptionner',form('Confirmer la réception',receipt127()+'<div class="full checklist">'+items.map(x=>'<label><input type="checkbox" name="receive" data-imei="'+esc(x.imei||'')+'" data-serial="'+esc(x.serial||'')+'" value="'+esc(x.id)+'">'+esc(x.name+' · '+deviceIdentity(x))+'</label>').join('')+'</div>',(d,k,fd)=>{
 const ids=fd.getAll('receive');if(!navigator.onLine||!ids.length||S.lot!==lot)throw Error(t('Vérifie la connexion et la sélection.'));
 return mutations('lot.receive',{...ctx,lot_id:lot,ids},k);
 }));}return html;}
 if(!partner||!owner())return needPartner();
 let html='';
 const labelParty=id=>partner.parties.find(p=>p.id===id)?.name||'—';
 const sumRow=(label,value,cls='')=>'<div class="lot-line '+cls+'"><span>'+esc(t(label))+'</span><strong>'+esc(value)+'</strong></div>';
 const countBox=(label,n)=>'<div><strong>'+esc(n)+'</strong><span>'+esc(t(label))+'</span></div>';
 const money=(v,c='DZD')=>v==null?t('Non calculable'):fmt(v,c);
 if(!S.lot){
  const [raw,drafts]=await Promise.all([paged('lots'),drafts127()]);
  const tracking=raw.length?await rpc('ship.progress',{lots:raw.map(x=>x.id)}):{};
  const lots=raw.map(l=>({...l,status:stage127(l,tracking[l.id])}));
  const filterKey=S.p+'|'+S.e;if(S.lotFilterScope!==filterKey){S.lotFilterScope=filterKey;S.lotFilter='all';S.lotSearch='';}const visibleLots=lots.filter(l=>(!S.lotFilter||S.lotFilter==='all'||l.status===S.lotFilter)&&String(l.reference||'').toLowerCase().includes(String(S.lotSearch||'').toLowerCase()));
  const cards=visibleLots.map(l=>{const total=Number(l.items||0),sold=Number(l.sold||0),pct=total?Math.round(100*sold/total):0;return '<article class="lot-v3-card"><div class="lot-v3-head"><span class="tile-icon">'+uiIcon('Lots')+'</span><div class="lot-v3-title"><strong>'+esc(l.reference)+'</strong><small>'+esc(labelParty(l.source_enterprise_id))+' → '+esc(labelParty(l.destination_enterprise_id))+'</small></div>'+status(l.status)+'</div><div class="lot-v3-counts">'+countBox('Téléphones',total)+countBox('Vendus',sold)+countBox('Non vendus',Math.max(0,total-sold))+'</div><div class="lot-v3-progress"><span>'+esc(t('Progression des ventes'))+'</span><strong>'+pct+' %</strong></div><progress max="100" value="'+pct+'" aria-label="'+esc(t('Progression des ventes'))+'"></progress>'+(l.closed_profit!=null?sumRow('Bénéfice clôturé',fmt(l.closed_profit,'DZD')):'')+'<div class="lot-v3-open">'+btn(l.status==='transit'&&l.destination_enterprise_id===S.e?'Réceptionner':'Voir le lot',()=>{S.lot=l.id;S.lotScrollTop=true;})+'</div></article>';}).join('');
  html='<div class="lot-v3-toolbar"><div class="lot-v3-overview">'+countBox('Lots affichés',lots.length)+countBox('En transit',countStatus(lots,'transit'))+countBox('Reçus',countStatus(lots,'received'))+countBox('Clôturés',countStatus(lots,'closed'))+'</div>'+'</div>';
  const totalPhones=lots.reduce((n,l)=>n+Number(l.items||0),0),soldPhones=lots.reduce((n,l)=>n+Number(l.sold||0),0);
  const overview='<div class="partner-capital-hero lot-partner-summary"><small>'+esc(t('Lots du partenariat'))+'</small><div class="partner-capital-value">'+esc(partnerLabel(partner))+'</div><div class="lot-v3-counts">'+countBox('Téléphones',totalPhones)+countBox('Vendus',soldPhones)+countBox('Non vendus',Math.max(0,totalPhones-soldPhones))+'</div><small>'+esc(t('Page chargée uniquement'))+'</small></div>';
  const filters=section('Filtrer les lots',form('Rechercher',field('reference','Référence','text',S.lotSearch||'',false)+selectMarkup('status','Statut',[{v:'all',label:'Tous'},{v:'draft',label:'Préparation'},{v:'purchased',label:'Acheté'},{v:'request',label:'Demande du magasin'},{v:'packing',label:'En préparation'},{v:'partial',label:'Réception partielle'},{v:'transit',label:'En transit'},{v:'received',label:'Reçus'},{v:'closed',label:'Clôturés'}],S.lotFilter||'all'),d=>{S.lotSearch=d.reference;S.lotFilter=d.status;return null;})+btn('Réinitialiser',()=>{S.lotSearch='';S.lotFilter='all';})+'<p class="muted">'+esc(visibleLots.length)+' / '+esc(lots.length)+' · '+esc(t('Page chargée uniquement'))+'</p>');
  return drafts+overview+html+filters+'<div class="lot-v3-list">'+(cards||'<p class="muted">'+esc(t('Aucun lot.'))+'</p>')+'</div>'+pager('lots',lots)+(lots.length===50?'<p class="muted">'+esc(t('Page chargée uniquement'))+'</p>':'');
 }
 const lotId=S.lot,lotPage='lot_detail:'+lotId;
 html='<div class="lot-v3-back">'+btn('Retour aux lots',()=>{S.lot='';S.lotScrollTop=true;})+'</div>';
 let lot;try{lot=await list('lot_detail',{lot_id:lotId,after:cursor(lotPage)});}catch(err){if(/Lot not found/i.test(err.message))return html+section('Lot','<p class="muted">'+esc(t('Le lot a été supprimé ou n’est plus accessible.'))+'</p>');throw err;}
 const iv=lot.inventory||[],summary=lot.summary||{},total=summary.total??iv.length,soldCount=summary.sold??iv.filter(x=>x.status==='sold').length;
 const [w,cp,tracking]=await Promise.all([list('wallets'),list('lot.cash_profit',{lot_id:lotId}),rpc('ship.progress',{lots:[lotId]})]);
 const path=tracking[lotId],phase=stage127({...lot.lot,items:total},path);
 const step=['transit','partial'].includes(phase)?1:phase==='received'?2:phase==='closed'?3:0,pct=total?Math.round(soldCount*100/total):0;
 const timeline='<div class="lot-v3-timeline">'+[total?'Acheté':'Préparation','Transit','Réception','Clôture'].map((label,j)=>'<div class="'+(j<=step?'done':'')+'"><i aria-hidden="true"></i><span>'+esc(t(label))+'</span></div>').join('')+'</div>';
 const rate=lot.closure?.rate??cp.valuation_rate;
 const counts=[['Téléphones',total],['Vendus',soldCount],['Disponibles',summary.available??iv.filter(x=>x.status==='available').length],['En transit',summary.transit??0]];
 for(const [key,label] of [['reserved','Réservés'],['incident','Incidents'],['returned','Retournés']])if(summary[key])counts.push([label,summary[key]]);
 html+='<section class="lot-v3-hero"><div class="lot-v3-head"><div class="lot-v3-title"><small>'+esc(t('Référence du lot'))+'</small><h2 title="'+esc(lot.lot.reference)+'">'+esc(/^LOT-[0-9a-f-]{36}$/i.test(lot.lot.reference)?lot.lot.reference.slice(0,12).toUpperCase():lot.lot.reference)+'</h2><details class="lot-ref128"><summary>'+esc(t('Référence complète'))+'</summary><bdi>'+esc(lot.lot.reference)+'</bdi></details></div>'+status(phase)+'</div><div class="lot-route"><div><small>'+esc(t('Expéditeur'))+'</small><strong>'+esc(labelParty(lot.lot.source_enterprise_id))+'</strong></div><span aria-hidden="true">→</span><div><small>'+esc(t('Destinataire'))+'</small><strong>'+esc(labelParty(lot.lot.destination_enterprise_id))+'</strong></div></div><div class="lot-v3-meta">'+esc(t('Créé le'))+' '+esc(date(lot.lot.created_at))+'</div>'+timeline+'<div class="lot-v3-counts">'+counts.map(([label,n])=>countBox(label,n)).join('')+'</div><div class="lot-v3-progress"><span>'+esc(t('Progression des ventes'))+'</span><strong>'+pct+' %</strong></div><progress max="100" value="'+pct+'" aria-label="'+esc(t('Progression des ventes'))+'"></progress></section>';
 html+=shipPanel127({...lot.lot,id:lotId},path);
 const insert127=html.length;
 const byCost=(key)=>{const rows=(summary.costs||[]).filter(x=>Number(x[key])!==0);return rows.length?rows.map(x=>fmt(x[key],x.currency)).join(' + '):summary.costs?'0':t('Non disponible');};
 const gain=cp.fifo_mode?cp.result_dzd_minor:cp.recovered_profit_minor, displayedGain=cp.reason==='closed'?gain:cp.estimated_sold_margin_minor;
 const shownCost=cp.reason==='closed'?cp.cost_minor:cp.estimated_cost_minor;
 const costRows=sumRow('Achat original',byCost('purchase_original_minor'))+sumRow('Achat net',byCost('purchase_net_minor'))+sumRow('Transport',byCost('transport_minor'))+sumRow('Autres frais',byCost('extra_minor'))+sumRow(cp.reason==='closed'?'Taux de change':'Taux moyen de valorisation',rate==null?t('Non enregistré'):String(Number(rate).toLocaleString(S.lang==='ar'?'ar-DZ':'fr-CA',{maximumFractionDigits:4}))+' DZD / CAD')+sumRow(cp.reason==='closed'?'Coût total converti':'Coût total estimé',money(shownCost),'total')+(cp.reason!=='closed'?sumRow('Valeur estimée du stock restant',money(cp.estimated_remaining_cost_minor))+sumRow('Taux réel de récupération',cp.rate==null?t('Non enregistré'):Number(cp.rate).toLocaleString('fr-CA',{maximumFractionDigits:4})+' DZD / CAD'): '');
 html+=section('Situation financière','<div class="lot-money-grid"><div class="lot-money-prime"><span>'+esc(t('Encaissé'))+'</span><strong>'+esc(money(cp.paid_minor))+'</strong></div><div><span>'+esc(t('Facturé'))+'</span><strong>'+esc(money(cp.billed_minor))+'</strong></div><div><span>'+esc(t('Créance restante'))+'</span><strong>'+esc(money(cp.due_minor))+'</strong></div><div><span>'+esc(t(cp.reason==='closed'?'Bénéfice définitif':'Marge provisoire sur les ventes'))+'</span><strong>'+esc(money(displayedGain))+'</strong></div></div><div class="lot-lines">'+costRows+'</div>'+((shownCost==null&&cp.reason!=='closed')?'<div class="lot-warning" role="status"><strong>'+esc(t('Taux de change manquant'))+'</strong><p>'+esc(t('Les coûts dans leur devise originale restent visibles. Le coût en DZD et le bénéfice ne peuvent pas être calculés sans un taux enregistré.'))+'</p>'+btn('Taux des mises de fonds',()=>{tabState.set('Caisses','Mises de fonds');S.page='Caisses';window.scrollTo(0,0);})+'</div>':cp.reason!=='closed'?'<p class="muted">'+esc(t('La valorisation est indicative ; une avance ou une clôture exige les transferts réels.'))+'</p>':''));
 if(summary.models?.length)html+=section('Répartition par modèle','<div class="lot-models">'+summary.models.map(m=>'<div class="lot-model"><strong>'+esc(m.name)+'</strong><span>'+esc(m.sold)+' / '+esc(m.total)+' '+esc(t('Vendus'))+'</span><progress max="'+Math.max(1,Number(m.total))+'" value="'+esc(m.sold)+'" aria-label="'+esc(t('Progression des ventes')+' '+m.name)+'"></progress></div>').join('')+'</div>');
 const itemCards=iv.map(i=>{const attr=i.attributes||{},specs=[attr.storage||attr.capacity,attr.color,attr.condition||attr.grade].filter(Boolean).join(' · '),sales=(i.sale_amounts||[]).map(x=>fmt(x.amount_minor,x.currency)).join(' + '),extra=(i.extra_costs||[]).map(x=>fmt(x.amount_minor,x.currency)).join(' + ');return '<article class="lot-phone"><div class="lot-phone-head"><span class="tile-icon">'+uiIcon('Stock')+'</span><div><strong>'+esc(i.name)+'</strong>'+(specs?'<small>'+esc(specs)+'</small>':'')+'</div>'+status(i.status)+'</div><div class="lot-phone-identity"><bdi>'+esc(i.imei||i.serial||i.id)+'</bdi>'+(i.imei2?'<bdi>IMEI 2 · '+esc(i.imei2)+'</bdi>':'')+(i.store_name?'<small>'+esc(i.store_name)+'</small>':'')+'</div><div class="lot-phone-money">'+sumRow('Achat net',fmt(i.net_purchase_cost_minor??i.purchase_cost_minor,i.purchase_currency))+sumRow('Transport',fmt(i.transport_cost_minor,i.transport_currency))+(extra?sumRow('Autres frais',extra):'')+sumRow('Vente',sales||t('Non vendu'))+sumRow(cp.reason==='closed'?'Coût actuel DZD':'Coût total estimé',money(cp.reason==='closed'?i.current_dzd_cost_minor:i.estimated_cost_dzd_minor))+(i.locked_profit_dzd_minor!=null?sumRow('Bénéfice clôturé',fmt(i.locked_profit_dzd_minor,'DZD')):i.status==='sold'?sumRow('Marge provisoire',money(i.estimated_margin_minor)):'')+'</div>'+(i.purchase_reference?'<small class="lot-v3-meta">'+esc(t('Référence facture'))+' : '+esc(i.purchase_reference)+'</small>':'')+'<div class="lot-v3-open">'+deviceLink(i.id,'Voir la fiche')+'</div></article>';}).join('');
 const phonesHtml=section('Téléphones du lot ('+total+')','<div class="lot-phones">'+itemCards+'</div>'+pager(lotPage,iv)+(total>iv.length?'<p class="muted">'+esc(t('Page chargée uniquement'))+'</p>':''));
 let management='',arrival127='';
 if(owner()&&partner.status==='active'&&navigator.onLine){
 const ctx=context(),lotId=S.lot;
 let check;try{check=await list('lot.delete.preview',{lot_id:lotId});}catch{}
 const reasons={stock_changed:'Suppression indisponible : des téléphones ont déjà été vendus, réservés ou modifiés.',imported:'Suppression indisponible : ce lot est lié à une facture importée.',linked:'Suppression indisponible : des opérations sont liées à ce lot.',approval:'Une confirmation liée à ce lot existe déjà.',source_only:'Seul le propriétaire expéditeur peut supprimer un brouillon.',closed:'Les lots clôturés ne peuvent pas être supprimés.'};
 if(check?.allowed){
 const direct=check.status==='draft';
 management+=section('Suppression du lot','<p class="muted">'+esc(t(direct?'Suppression définitive du lot et de ses articles.':'Tous les propriétaires doivent confirmer la suppression.'))+' · '+esc(check.count)+' '+esc(t('Produit'))+'</p>'+btn(direct?'Supprimer le lot':'Demander la suppression',async()=>{
 if(S.e!==ctx.enterprise_id||S.p!==ctx.partnership_id||S.lot!==lotId)throw Error('Actualise le lot avant de continuer.');
 if(!confirm(t(direct?'Confirmer la suppression définitive ?':'Envoyer une demande de suppression définitive ?')+'\n'+check.reference+' · '+check.count+' '+t('Produit')))return null;
 const payload={lot_id:lotId,fingerprint:check.fingerprint};
 const r=await mutations(direct?'lot.delete':'approval.request',direct?{...ctx,...payload}:{...ctx,operation:'delete_lot',payload},crypto.randomUUID());
 if(direct&&r?.ok){S.lot='';for(const cart of S.purchaseCarts.values())if(cart.lot===lotId)cart.lot='';}
 return r;
 },'danger'));
 }else management+=section('Suppression du lot','<p class="muted">'+esc(t(reasons[check?.reason]||'Vérification de suppression indisponible.'))+'</p>');
 }
 if(lot.lot.status==='transit'){
 const before127=management;management='';
 const destination=lot.lot.destination_enterprise_id;
 const candidates=iv.filter(x=>x.status==='transit');
 if(!destination||destination!==S.e){
 management+=section('Réceptionner','<p class="muted">Entreprise destinataire : '+esc(partner.parties.find(x=>x.id===destination)?.name||'Non identifiée')+'. La réception doit être effectuée dans son espace.</p>'+(path&&!path.ready?'<p>Aucun magasin en Algérie configuré chez ce destinataire. Vérifie le sens de l’envoi.</p>':'')+(S.home.enterprises.some(e=>e.id===destination&&e.role==='owner')?btn('Ouvrir le destinataire',()=>wsOpenScope({enterprise_id:destination,partnership_id:S.p,id:lotId},'Lots'),'primary',true):''));
 }else if(!stores.length||path&&!path.ready&&path?.dz){management+=setupStore127(destination,lotId,path?.dz);}
 else{
 const ctx=context(),lotId=S.lot,eligible127=path?.dz?stores.filter(x=>x.country==='DZ'):stores,storeIds=new Set(eligible127.map(x=>x.id));
 const fields=receipt127()+selectMarkup('receiving_store','Magasin de réception',options(eligible127),eligible127.length===1?eligible127[0].id:'')+'<div class="full checklist" style="max-height:none">'+candidates.map(x=>'<label><input type="checkbox" name="receive" data-imei="'+esc(x.imei||'')+'" data-alt="'+esc(x.imei2||'')+'" data-serial="'+esc(x.serial||'')+'" value="'+esc(x.id)+'" >'+esc(x.name+' · '+deviceIdentity(x))+'</label>').join('')+'</div>'+selectMarkup('receive_mode','Mode de réception',[option('selected','Téléphones sélectionnés'),option('all','Tout le lot')],'selected');
 management+=section('Réceptionner',form('Confirmer la réception',fields,async(d,k,fd)=>{
 if(!navigator.onLine||S.e!==ctx.enterprise_id||S.p!==ctx.partnership_id||S.lot!==lotId||!storeIds.has(d.receiving_store))throw Error('Actualise le lot et choisis un magasin valide.');
 const payload={...ctx,lot_id:lotId,store_id:d.receiving_store};
 if(d.receive_mode==='all'){if(!confirm('Confirmer la réception physique de tout le lot ?'))return null;return mutations('lot.receive',{...payload,all:true},k);}
 let ids=fd.getAll('receive');
 if(!ids.length)throw Error('Sélectionne au moins un téléphone.');
 return mutations('lot.receive',{...payload,ids},k);
 }));
 }
 arrival127=management;management=before127;
 }
 const profitReason={closed:'Taux définitif du lot',eligible:'Coût récupéré, avance possible',not_received:'Lot pas encore reçu',unfunded:'Financement à confirmer',insufficient_recovery:'Transferts de récupération insuffisants',cost_not_recovered:'Coût pas encore récupéré',missing_rate:'Taux manquant',unsupported_currency:'Conversion de devise à confirmer',exceptional_loss:'Répartition exceptionnelle : attendre la clôture'};
 const shares=cp.shares||[], dzdWallets=w.filter(x=>x.currency==='DZD');
 if(cp.fifo_mode){
  const blockers={stock_remaining:'Stock restant',unsettled_sales:'Créance non réglée',unsettled_funding:'Financement non réglé',held_deposit:'Acompte non réglé',missing_lot_rate:'Taux du lot manquant',recovery_incomplete:'Récupération incomplète',pending_lot_approval:'Opération en attente',lot_not_received:'Lot non reçu',unsupported_currency:'Devise non prise en charge',unsupported_sale:'Vente non prise en charge',allocation_exceeds_receipts:'Affectation supérieure aux recettes',invalid_contract_split:'Répartition contractuelle invalide'};
  html+=section('Récupération et clôture','<div class="grid">'+metric('Coûts du lot',fmt(cp.cost_minor,'DZD'))+metric('Encaissé',fmt(cp.paid_minor,'DZD'))+metric('Créance restante',fmt(cp.due_minor,'DZD'))+metric('Transféré en CAD',fmt(cp.allocated_cad_minor,'CAD'))+metric('Recettes non affectées',fmt(cp.unallocated_receipts_dzd_minor,'DZD'))+metric('Articles restants',cp.remaining_quantity??'—')+metric('Statut',t(cp.costs_recovered?'Coûts récupérés':'Coûts non récupérés'))+metric(cp.reason==='closed'?'Résultat définitif':'Résultat provisoire',fmt(cp.result_dzd_minor,'DZD'))+'</div>'+
   (cp.reason==='closed'?'':cp.closure_ready?'<p>'+esc(t('Clôture possible'))+'</p>':'<p class="muted">'+(cp.blockers||[]).map(b=>esc(t(blockers[b]||b))).join(' · ')+'</p>')+
   '<p class="muted">'+esc(t('Distribution non disponible tant que les droits financiers ne sont pas intégrés.'))+'</p>'+table(['Parties','Répartition du résultat'],shares.map(x=>[esc(partner.parties.find(y=>y.id===x.party_id)?.name||x.party_id),fmt(x.share_minor,'DZD')])));
 }else html+=section('Répartition du bénéfice','<p class="muted">'+esc(t(profitReason[cp.reason]||'—'))+'</p><div class="lot-parties">'+shares.map(x=>'<article class="lot-party"><strong>'+esc(labelParty(x.party_id))+'</strong>'+sumRow('Part du bénéfice',gain==null?t('Non calculable'):fmt(x.share_minor,'DZD'))+sumRow('Avance nette',fmt(x.advanced_minor,'DZD'))+sumRow('Disponible pour avance',fmt(x.available_minor,'DZD'))+(cp.reason==='closed'?sumRow('Solde après clôture',money(x.adjustment_minor)):'')+'</article>').join('')+'</div>');
 const advanceFields=autoCash131(dzdWallets,{party:true,currency:'DZD'})+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+coin('amount','Montant');
 if(cp.eligible&&dzdWallets.length&&shares.some(x=>BigInt(x.available_minor)>0n))management+=section('Avance sur bénéfice',form('Demander confirmation',advanceFields,(d,k)=>request('profit_advance',{...d,lot_id:S.lot,amount_minor:amount(d.amount)},k)));
 if(dzdWallets.length&&shares.some(x=>BigInt(x.advanced_minor)>0n))management+=section('Régularisation avance bénéfice',form('Demander confirmation',advanceFields,(d,k)=>request('profit_repay',{...d,lot_id:S.lot,amount_minor:amount(d.amount)},k)));

 if(lot.lot.status==='received'&&(!cp.fifo_mode||cp.closure_ready))management+=section('Clôturer le lot',btn('Demander confirmation',()=>request('close_lot',{lot_id:S.lot},crypto.randomUUID())));
 if(lot.lot.status!=='closed')management+=section('Financement',form('Demander confirmation',selectMarkup('inventory_id','Produit',options(iv))+selectMarkup('cost_kind','Coût',[option('purchase',t('Achat')),option('transport',t('Transport'))])+autoCash131(w,{party:true})+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+selectMarkup('payment_source','Source',[option('common',t('Commun')),option('capital',t('Capital')),option('advance',t('Avance'))],'common'),(d,k)=>request('fund_item',d,k)));
 return html.slice(0,insert127)+arrival127+html.slice(insert127)+(management?'<details class="lot-management"'+(lot.lot.status==='transit'||lot.lot.status==='draft'?' open':'')+'><summary>'+esc(t('Gestion du lot'))+'</summary>'+management+'</details>':'')+phonesHtml;
}
Object.assign(AR,{'Session d’achat':'جلسة شراء','Budget restant':'الميزانية المتبقية','Achats sélectionnés':'المشتريات المختارة','Budget prévu':'الميزانية المحددة','Budget et destination':'الميزانية والوجهة','Devise du budget':'عملة الميزانية','Téléphone à sélectionner':'اختيار الهاتف','Lire boîte / écran (gratuit)':'قراءة العلبة أو الشاشة مجاناً','Identifier le téléphone':'التعرف على الهاتف','Effacer la fiche':'مسح البطاقة','OCR et TAC gratuits ; iFreeiCloud si activé dans les réglages.':'قراءة OCR وTAC مجاناً وiFreeiCloud عند تفعيله في الإعدادات.','Prix fournisseur total (facultatif)':'إجمالي سعر المورد (اختياري)','Prix négocié total':'إجمالي السعر المتفاوض عليه','Prix fournisseur':'سعر المورد','Ajouter à la sélection':'إضافة إلى الاختيار','Panier du lot':'سلة الدفعة','Budget dépassé.':'تم تجاوز الميزانية.','Autres devises exclues du budget.':'العملات الأخرى غير مدرجة في الميزانية.','Budget achats uniquement, hors transport.':'ميزانية الشراء فقط دون النقل.','Lecture en cours.':'القراءة جارية.','IMEI déjà dans le panier.':'رقم IMEI موجود في السلة.','Vérifie les deux IMEI.':'تحقق من رقمي IMEI.'});
Object.assign(AR,{'Référence facture (facultative)':'مرجع الفاتورة (اختياري)','Nouveau lot créé automatiquement à la validation.':'يتم إنشاء شحنة جديدة تلقائياً عند التأكيد.','Choisis un magasin dans le pays de vente.':'اختر متجراً في بلد البيع.'});
async function editPurchaseRow(st,i,x,destinations,onSave){
 const d=document.createElement('dialog');d.className='client-dialog';const al=st.allocations[i]||{destination:st.destination,country:st.country};
 const major=v=>v==null?'':(BigInt(v)/100n).toString()+'.'+String(BigInt(v)%100n).padStart(2,'0');
 d.innerHTML='<div class="toolbar"><h2>'+esc(x.name)+'</h2><button type="button" data-close class="secondary">×</button></div><form><label>'+esc(t('Prix négocié total'))+'<input name="cost" inputmode="decimal" required value="'+esc(major(x.purchase_cost_minor))+'"></label><label>'+esc(t('Prix fournisseur total (facultatif)'))+'<input name="quote" inputmode="decimal" value="'+esc(major(st.quotes[i]))+'"></label>'+(S.p?selectMarkup('destination','Destination',destinations,al.destination):'')+selectMarkup('country','Pays de vente',[{v:'DZ',label:t('Algérie')},{v:'CA',label:t('Canada')}],al.country)+'<p role="status"></p><button>'+esc(t('Enregistrer'))+'</button></form>';
 document.body.append(d);d.onclose=()=>d.remove();d.querySelector('[data-close]').onclick=()=>d.close();d.querySelector('form').onsubmit=ev=>{ev.preventDefault();try{const f=Object.fromEntries(new FormData(ev.target)),fields=st.rows[i].split(';');amount(f.cost);const quote=f.quote?amount(f.quote):null;fields[5]=f.cost.trim();const rows=st.rows.slice();rows[i]=fields.join(';');parseInvoiceRows(rows.join('\n'));st.rows=rows;st.unpriced[i]=amount(f.cost)==='0';st.quotes[i]=quote;st.allocations[i]={destination:S.p?f.destination:null,country:f.country};onSave();d.close();}catch(e){d.querySelector('[role=status]').textContent=e.message;}};d.showModal();
}
async function openPurchaseSessions(root,key,st,messagesOnly,saveNow){
 const ctx=context(),d=document.createElement('dialog');d.className='client-dialog purchase-session-dialog';d.innerHTML='<div class="toolbar"><h2>'+esc(t('Sessions d’achat'))+'</h2><button type="button" class="secondary" data-close>×</button></div><p role="status"></p><div data-sessions></div><div data-session-view></div>';
 document.body.append(d);let timer,selected='',loading=false;const q=s=>d.querySelector(s),valid=()=>d.open&&root.isConnected&&cartScope()===key;
 const status=v=>q('[role=status]').textContent=v;d.onclose=()=>{clearTimeout(timer);d.remove();};q('[data-close]').onclick=()=>d.close();d.showModal();
 const refresh=async()=>{if(!valid()||loading||!selected)return;loading=true;try{const r=await rpc('purchase.session.get',{...ctx,session_id:selected});if(!valid())return;const view=q('[data-session-view]'),existing=view.querySelector('textarea')?.value||'';
 view.innerHTML='<strong>'+esc(t(r.owned?'Ma session':'Session partagée'))+'</strong><p class="muted">'+esc(t(r.status==='draft'?'En cours':'Terminée'))+'</p>'+(!r.owned?(r.state.preview||[]).map(x=>'<div class="buy-review-line"><strong>'+esc(x.name)+'</strong><small>'+esc(x.quantity)+(x.price!=null?' · '+esc(fmt(x.price,x.currency)):'')+'</small></div>').join(''):'')+'<h3>'+esc(t('Messages de la session'))+'</h3>'+(r.messages||[]).map(m=>'<div class="session-message"><small>'+esc(t(m.sender==='buyer'?'Acheteur':'Partenaire'))+'</small><p>'+esc(m.text)+'</p></div>').join('')+((r.status==='draft'&&(r.owned||r.access==='suggest'))?'<form data-comment><label>'+esc(t('Suggestion ou message'))+'<textarea name="message" maxlength="500" required>'+esc(existing)+'</textarea></label><button>'+esc(t('Envoyer'))+'</button></form>':'')+'<button type="button" class="secondary" data-refresh>'+esc(t('Actualiser'))+'</button>'+(r.owned&&r.status==='draft'?'<button type="button" data-resume>'+esc(t('Reprendre'))+'</button><button type="button" class="secondary" data-cancel>'+esc(t('Annuler le brouillon'))+'</button>':'');
 view.querySelector('[data-refresh]').onclick=()=>refresh();const f=view.querySelector('[data-comment]');if(f)f.onsubmit=async e=>{e.preventDefault();const button=f.querySelector('button');button.disabled=true;try{await rpc('purchase.session.comment',{...ctx,session_id:selected,message:f.elements.message.value});f.elements.message.value='';await refresh();}catch(err){status(err.message);}finally{button.disabled=false;}};
 const resume=view.querySelector('[data-resume]');if(resume)resume.onclick=async()=>{if((st.rows.length||st.offers?.length)&&st.sessionId!==selected&&!confirm(t('Remplacer le panier ouvert par ce brouillon ?')))return;if(r.store_id!==ctx.store_id){status(t('Sélectionne le magasin de cette session avant de la reprendre.'));return;}if(!valid())return;const x=r.state;const next={...st,checked127:[],...Object.fromEntries(['rows','supplier','reference','wallet','destination','country','currency','budget','budgetCurrency','quotes','offers','allocations','purchaseCountry','step','excluded','specs','unpriced','settlement','fund','checked127'].filter(k=>x[k]!==undefined).map(k=>[k,x[k]])),imeiDetails:new Map(x.imeiDetails||[]),sessionId:r.id,revision:r.revision,access:r.access,observer:r.observer_id||'',showPrices:r.show_prices,commitAttempt:null,pendingFinalize:null};if(next.rows.length)parseInvoiceRows(next.rows.join('\n'));S.purchaseCarts.set(key,next);d.close();await render();};
 const cancel=view.querySelector('[data-cancel]');if(cancel)cancel.onclick=async()=>{if(!confirm(t('Annuler ce brouillon ?')))return;try{await rpc('purchase.session.cancel',{...ctx,session_id:selected,revision:r.revision});if(st.sessionId===selected)S.purchaseCarts.delete(key);d.close();await render();}catch(e){status(e.message);}};
 }catch(e){if(valid())status(e.message);}finally{loading=false;clearTimeout(timer);if(valid())timer=setTimeout(()=>{if(!document.hidden)refresh();else timer=setTimeout(refresh,20000);},20000);}};
 try{if(S.resume127){selected=S.resume127;S.resume127='';await refresh();}else if(messagesOnly){if(!st.sessionId)await saveNow();selected=st.sessionId;await refresh();}else{const rows=await rpc('purchase.session.list',ctx);if(!valid())return;q('[data-sessions]').innerHTML=rows.length?rows.map(x=>'<button type="button" class="secondary" data-session-id="'+esc(x.id)+'">'+esc(x.owned?(x.supplier||t('Mon brouillon')):x.source+' · '+t('Session partagée'))+' · '+esc(date(x.updated_at))+'</button>').join(''):'<p>'+esc(t('Aucune session ouverte'))+'</p>';for(const b of q('[data-sessions]').querySelectorAll('button'))b.onclick=()=>{selected=b.dataset.sessionId;refresh();};}}catch(e){status(e.message);}
}
Object.assign(AR,{'Sessions d’achat':'جلسات الشراء','Reprendre ou suivre une session':'استئناف أو متابعة جلسة','Enregistrer le brouillon':'حفظ المسودة','Brouillon enregistré':'تم حفظ المسودة','Suivi par un partenaire':'متابعة الشريك','Privé':'خاص','Lecture seule':'عرض فقط','Lecture et suggestions':'عرض واقتراحات','Partenaire invité':'الشريك المدعو','Partager les prix':'مشاركة الأسعار','Messages de la session':'رسائل الجلسة','Négociation par modèle':'التفاوض حسب الطراز','Prix négocié':'السعر المتفاوض عليه','Enregistrer le tarif':'حفظ السعر','Économies négociées':'التوفير بالتفاوض','Relancer le scanner après chaque ajout':'إعادة تشغيل الماسح بعد كل إضافة','Ma session':'جلستي','Session partagée':'جلسة مشتركة','Suggestion ou message':'اقتراح أو رسالة','Reprendre':'استئناف','Annuler le brouillon':'إلغاء المسودة','Aucune session ouverte':'لا توجد جلسة مفتوحة'});
function purchaseCurrency125(country){return country==='CA'?'CAD':country==='DZ'?'DZD':''}
function purchaseEnabled125(country){return ['CA','DZ'].includes(country)&&(stores.find(x=>x.id===S.s)?.country===country||!S.s&&(S.countryList125||[]).includes(country))}
function purchaseDefault125(){const shop=stores.find(x=>x.id===S.s);return shop?.country||((S.countryList125||[]).length===1?S.countryList125[0]:'')}
function countryInput125(value,cart=false){
 const shop=stores.find(x=>x.id===S.s),opts=[option('CA',t('Canada')),option('DZ',t('Algérie'))].filter(o=>!shop||o.v===shop.country);
 const label=t('Pays d’achat et de stockage');
 return '<div class="country125"><label>'+esc(label)+'<select '+(cart?'data-buy-field="purchaseCountry"':'name="purchase_country"')+' required><option value="">'+esc(t('Choisir'))+'</option>'+opts.map(o=>'<option value="'+o.v+'" '+(o.v===value?'selected':'')+'>'+esc(o.label)+'</option>').join('')+'</select></label>'+(!shop?'<button type="button" class="secondary" data-country-activate125>'+esc(t('Activer le stock dans ce pays'))+'</button><small>'+esc(t('Sans magasin physique'))+'</small>':'')+'</div>';
}
function purchaseCartState(){const key=cartScope();if(!S.purchaseCarts.has(key))S.purchaseCarts.set(key,{rows:[],supplier:'',reference:'',wallet:'',destination:'',country:purchaseDefault125(),purchaseCountry:purchaseDefault125(),currency:purchaseCurrency125(purchaseDefault125())||'CAD',budget:'',budgetCurrency:purchaseCurrency125(purchaseDefault125())||'CAD',quotes:[],offers:[],allocations:[],sessionId:'',revision:0,access:'private',observer:'',showPrices:false});return S.purchaseCarts.get(key);}
function purchaseCartMarkup(lots,ws){
 const st=purchaseCartState(),destinations=partnerParties();if(!st.purchaseCountry)st.purchaseCountry=purchaseDefault125();if(!st.rows.length&&!st.sessionId){st.currency=st.budgetCurrency=purchaseCurrency125(st.purchaseCountry)||'CAD';if(!st.country)st.country=st.purchaseCountry;}S.purchaseCartInputs={ws,destinations};
 if(st.destination&&!destinations.some(x=>x.v===st.destination))st.destination='';cartCash131(st,ws);
 const collab='<div class="buy-session"><h3>'+esc(t('Sessions d’achat'))+'</h3><div class="buy-lot-tools"><button type="button" class="secondary" data-buy-action="sessions">'+esc(t('Reprendre ou suivre une session'))+'</button><button type="button" data-buy-action="save-session">'+esc(t('Enregistrer le brouillon'))+'</button></div><p data-session-status role="status"></p>'+(S.p?'<label>'+esc(t('Suivi par un partenaire'))+'<select data-buy-field="access">'+[['private','Privé'],['view','Lecture seule'],['suggest','Lecture et suggestions']].map(([v,l])=>'<option value="'+v+'" '+(st.access===v?'selected':'')+'>'+esc(t(l))+'</option>').join('')+'</select></label><label>'+esc(t('Partenaire invité'))+'<select data-buy-field="observer"><option value="">'+esc(t('Choisir'))+'</option>'+destinations.filter(x=>x.v!==S.e).map(x=>'<option value="'+esc(x.v)+'" '+(x.v===st.observer?'selected':'')+'>'+esc(x.label)+'</option>').join('')+'</select></label><label class="inline-check"><input type="checkbox" data-buy-field="showPrices" '+(st.showPrices?'checked':'')+'> '+esc(t('Partager les prix'))+'</label>':'')+'<button type="button" class="secondary" data-buy-action="session-messages">'+esc(t('Messages de la session'))+'</button></div>';
 const controls=countryInput125(st.purchaseCountry,true)+'<label>'+esc(t('Fournisseur'))+'<input data-buy-field="supplier" maxlength="200" value="'+esc(st.supplier)+'"></label><label>'+esc(t('Référence facture (facultative)'))+'<input data-buy-field="reference" maxlength="200" value="'+esc(st.reference)+'"></label>'+(S.p?'<label>'+esc(t('Destination'))+'<select data-buy-field="destination"><option value="">'+esc(t('Choisir'))+'</option>'+destinations.map(x=>'<option value="'+esc(x.v)+'" '+(x.v===st.destination?'selected':'')+'>'+esc(x.label)+'</option>').join('')+'</select></label><p class="buy-lot-auto">'+esc(t('Nouveau lot créé automatiquement à la validation.'))+'</p>':'<p class="muted" data-buy-auto-cash></p>')+'<label>'+esc(t('Pays de destination'))+'<select data-buy-field="country"><option value="">'+esc(t('Choisir'))+'</option>'+[['DZ','Algérie'],['CA','Canada']].map(([v,label])=>'<option value="'+v+'" '+(st.country===v?'selected':'')+'>'+esc(t(label))+'</option>').join('')+'</select></label>';
 return section('Achat par lot','<div id="purchase-cart" class="cart-workspace buy-lot"><div class="buy-lot-hero"><div class="buy-lot-heading"><span>'+esc(t('Session d’achat'))+'</span><strong data-buy-count>0</strong></div><div class="buy-lot-balance"><small>'+esc(t('Budget restant'))+'</small><strong data-buy-balance>—</strong></div><div class="buy-lot-progress" role="progressbar" aria-label="Budget" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i data-buy-progress></i></div><div class="buy-lot-metrics"><span>'+esc(t('Achats sélectionnés'))+'<strong data-buy-spent>—</strong></span><span>'+esc(t('Budget prévu'))+'<strong data-buy-budget>—</strong></span></div><p data-buy-budget-note role="status"></p><div class="buy-lot-metrics"><span>'+esc(t('Économies négociées'))+'<strong data-buy-savings>—</strong></span></div></div><div class="buy-lot-settings"><h3>'+esc(t('Budget et destination'))+'</h3><div class="buy-lot-budget-fields"><label>'+esc(t('Budget prévu'))+'<input data-buy-field="budget" inputmode="decimal" value="'+esc(st.budget||'')+'" placeholder="0,00"></label><label>'+esc(t('Devise du budget'))+'<select data-buy-field="budgetCurrency">'+curOpts.map(c=>'<option '+(c.v===(st.budgetCurrency||st.currency)?'selected':'')+'>'+esc(c.v)+'</option>').join('')+'</select></label></div><p class="buy-lot-destination">'+esc(t('Magasin'))+' · '+esc(stores.find(x=>x.id===S.s)?.name||t('Non disponible'))+'</p><div class="cart-payment">'+controls+'</div></div><p class="muted">'+esc(t(S.p?'Les coûts sont enregistrés par lot ; le financement commun reste une opération distincte à confirmer.':'Achat personnel payé par la caisse sélectionnée ; transport à enregistrer séparément.'))+'</p>'+collab+'<details class="buy-session" open><summary>'+esc(t('Négociation par modèle'))+'</summary><div class="buy-line-fields"><label>'+esc(t('Modèle'))+'<input data-offer="name"></label><label>'+esc(t('Quantité prévue'))+'<input data-offer="units" type="number" min="1" max="100" inputmode="numeric"></label><label>'+esc(t('Prix fournisseur'))+'<input data-offer="quote" inputmode="decimal"></label><label>'+esc(t('Prix négocié'))+'<input data-offer="cost" inputmode="decimal"></label><label>'+esc(t('Devise'))+'<select data-offer="currency">'+curOpts.map(c=>'<option '+(c.v===st.currency?'selected':'')+'>'+esc(c.v)+'</option>').join('')+'</select></label></div><button type="button" data-buy-action="offer">'+esc(t('Enregistrer le tarif'))+'</button><div data-buy-offers></div></details><details class="purchase-add" open><summary>'+esc(t('Téléphone à sélectionner'))+'</summary><div class="buy-lot-scan"><button type="button" data-buy-action="scan">'+uiIcon('Scanner')+esc(t('Scanner IMEI 1'))+'</button><button type="button" class="secondary" data-device-photo>'+esc(t('Lire boîte / écran (gratuit)'))+'</button></div><div class="buy-lot-tools"><button type="button" class="secondary" data-buy-action="scan2">'+esc(t('Scanner IMEI 2'))+'</button><button type="button" class="secondary" data-buy-action="identify">'+esc(t('Identifier le téléphone'))+'</button><button type="button" class="secondary" data-buy-action="reset">'+esc(t('Effacer la fiche'))+'</button></div><label class="inline-check"><input type="checkbox" data-buy-field="nextScan" '+(st.nextScan?'checked':'')+'> '+esc(t('Relancer le scanner après chaque ajout'))+'</label><p class="muted" data-buy-identity role="status">'+esc(t('OCR et TAC gratuits ; iFreeiCloud si activé dans les réglages.'))+'</p><div class="buy-line-fields"><label>'+esc(t('Produit'))+'<input data-buy-line="name"></label><label>'+esc(t('Stockage'))+'<input data-buy-line="storage"></label><label>'+esc(t('Couleur'))+'<input data-buy-line="color"></label>'+characteristicFields({},true)+'<label>'+esc(t('Catégorie'))+'<input data-buy-line="category" value="Téléphone"></label><label>'+esc(t('IMEI 1'))+'<input data-buy-line="imei" maxlength="15" inputmode="numeric"></label><label>'+esc(t('IMEI 2 (facultatif)'))+'<input data-buy-line="imei2" maxlength="15" inputmode="numeric"></label><label>'+esc(t('Numéro de série'))+'<input data-buy-line="serial"></label><label>'+esc(t('Quantité'))+'<input data-buy-line="qty" type="number" min=".001" step=".001" value="1"></label><label>'+esc(t('Prix fournisseur total (facultatif)'))+'<input data-buy-line="quote" inputmode="decimal"></label><label>'+esc(t('Prix négocié total'))+'<input data-buy-line="cost" inputmode="decimal"></label><label>'+esc(t('Devise'))+'<select data-buy-line="currency">'+curOpts.map(c=>'<option '+(c.v===st.currency?'selected':'')+'>'+esc(c.v)+'</option>').join('')+'</select></label><label>'+esc(t('Transport'))+'<input data-buy-line="transport" inputmode="decimal" value="0"></label><label>'+esc(t('Devise transport'))+'<select data-buy-line="transportCurrency">'+curOpts.map(c=>'<option '+(c.v==='DZD'?'selected':'')+'>'+esc(c.v)+'</option>').join('')+'</select></label></div><div class="hub-actions"><button type="button" class="buy-lot-add" data-buy-action="add">'+esc(t('Ajouter à la sélection'))+'</button></div></details><details><summary>'+esc(t('Ajouter depuis une facture'))+'</summary><label>'+esc(t('PDF texte / CSV'))+'<input type="file" data-buy-file accept=".pdf,.csv,.txt"></label><label>'+esc(t('Lignes à vérifier'))+'<textarea data-buy-import rows="4"></textarea></label><p class="muted">Produit; catégorie; IMEI; série; quantité; coût total; devise; transport; devise transport; IMEI2 (facultatif)</p><div class="hub-actions"><button type="button" class="secondary" data-buy-action="read">'+esc(t('Lire facture'))+'</button><button type="button" data-buy-action="append">'+esc(t('Ajouter les lignes vérifiées'))+'</button></div></details><div class="buy-lot-cart"><h3>'+esc(t('Panier du lot'))+'</h3><div data-buy-list></div></div><div data-buy-summary class="cart-summary"></div><label class="inline-check"><input type="checkbox" data-buy-verified> '+esc(t('J’ai vérifié les articles, les coûts et la destination.'))+'</label><p class="muted" data-buy-message role="status"></p><button type="button" class="cart-commit" data-buy-action="commit">'+esc(t('Valider les achats'))+'</button></div>');
}
function bindPurchaseCart(){
 const root=$('purchase-cart');if(!root)return;
 const key=cartScope(),st=purchaseCartState(),inputs=S.purchaseCartInputs;let busy=false;st.quotes??=Array(st.rows.length).fill(null);st.offers??=[];st.allocations??=Array(st.rows.length).fill(null);const account127=S.home.account_id;
 const q=sel=>root.querySelector(sel),msg=v=>{q('[data-buy-message]').textContent=v;};
 const parsed=()=>parseInvoiceRows(st.rows.join('\n'));
 const line=k=>q('[data-buy-line='+k+']');
 const identity=v=>{q('[data-buy-identity]').textContent=v;};
 const reset=()=>{for(const k of ['imei','imei2','serial','storage','color','name','quote','cost',...characteristicKeys]){line(k).value='';delete line(k).dataset.imeiSuggestion;}line('qty').value='1';line('transport').value='0';identity(t('OCR et TAC gratuits ; iFreeiCloud si activé dans les réglages.'));};
 const identify=async value=>{if(!/^\d{15}$/.test(value))throw Error(t('IMEI invalide.'));if(parsedSafe().some(x=>x.imei===value||x.attributes.imei2===value))throw Error(t('IMEI déjà dans le panier.'));await identifyPurchase(value,line,()=>root.isConnected&&cartScope()===key&&line('imei').value===value,identity);};
 const parsedSafe=()=>st.rows.length?parsed():[];
 st.excluded??=[];st.specs??=[];st.unpriced??=[];
 const snapshot=()=>({checked127:[...(st.checked127||[])],step:st.step,purchaseCountry:st.purchaseCountry,specs:structuredClone(st.specs),excluded:st.excluded.slice(),unpriced:st.unpriced.slice(),settlement:st.settlement,fund:st.fund,rows:st.rows.slice(),supplier:st.supplier,reference:st.reference,wallet:st.wallet,destination:st.destination,country:st.country,currency:st.currency,budget:st.budget,budgetCurrency:st.budgetCurrency,quotes:st.quotes.slice(),offers:st.offers.slice(),allocations:st.allocations.slice(),imeiDetails:[...(st.imeiDetails||new Map())],preview:parsedSafe().filter((_,i)=>!st.excluded[i]).map(x=>({name:x.name,quantity:x.quantity,price:x.purchase_cost_minor,currency:x.purchase_currency}))});
 const status=v=>{if(root.isConnected)q('[data-session-status]').textContent=v;};
 const saveNow=(ctx=context())=>{clearTimeout(st.timer127);const data=snapshot();const access=st.access||'private',observer=st.observer||null,showPrices=!!st.showPrices;st.sessionId||=crypto.randomUUID();const sid=st.sessionId;const run=async()=>{if(S.home?.account_id!==account127||S.purchaseCarts.get(key)!==st)return;const r=await rpc('purchase.session.save',{...ctx,session_id:sid,revision:st.revision||0,access,observer_id:observer,show_prices:showPrices,state:data});st.revision=r.revision;status(t('Brouillon enregistré'));return r;};st.chain127=(st.chain127||Promise.resolve()).catch(()=>{}).then(run);return st.chain127;};
 const schedule=(urgent=false)=>{
  if(st.pendingFinalize)return;
  if(!navigator.onLine)return status(t('Connexion requise · modifications non enregistrées'));
  status(t('Enregistrement…'));
  clearTimeout(st.timer127);
  const ctx=context(),save=()=>{if(S.home?.account_id===account127&&S.purchaseCarts.get(key)===st)saveNow(ctx).catch(e=>status(e.message));};
  if(urgent)save();else st.timer127=setTimeout(save,500);
 };
 const applyOffer=()=>{const offer=st.offers.find(o=>o.name.trim().toLowerCase()===line('name').value.trim().toLowerCase());if(offer&&!line('cost').value){line('cost').value=offer.cost;line('quote').value=offer.quote;line('currency').value=offer.currency;}};
 const allocation=i=>st.allocations[i]||{destination:st.destination,country:st.country};
 const groupsValid=(rows,i)=>rows.every(row=>{const x=allocation(i);return purchaseEnabled125(st.purchaseCountry)&&row.purchase_currency===purchaseCurrency125(st.purchaseCountry)&&(!S.p?x.country===st.purchaseCountry:inputs.destinations.some(d=>d.v===x.destination)&&(x.destination===S.e?x.country===st.purchaseCountry:st.purchaseCountry==='CA'&&x.country==='DZ'));});
 const draw=()=>{
  const all=parsedSafe(),rows=all.filter((_,i)=>!st.excluded[i]);
  q('[data-buy-offers]').innerHTML=st.offers.map((o,i)=>'<div class="buy-review-line"><div><strong>'+esc(o.name)+'</strong><small>'+esc((o.units?o.units+' × ':'')+(o.quote||'')+(o.quote&&o.cost?' → ':'')+o.cost+' '+o.currency)+'</small></div><button type="button" class="secondary" data-buy-action="use-offer" data-offer-index="'+i+'">'+esc(t('Utiliser'))+'</button><button type="button" class="secondary" data-buy-action="remove-offer" data-offer-index="'+i+'">×</button></div>').join('');
  const savings=all.reduce((n,x,i)=>!st.excluded[i]&&x.purchase_currency===(st.budgetCurrency||st.currency)&&st.quotes[i]!=null?n+BigInt(st.quotes[i])-BigInt(x.purchase_cost_minor):n,0n);q('[data-buy-savings]').textContent=fmt(savings,st.budgetCurrency||st.currency);
  q('[data-buy-list]').innerHTML=all.length?all.map((x,i)=>'<article class="journey97-item" data-index="'+i+'"><input type="checkbox" aria-label="'+esc(t('Sélectionner')+' '+deviceIdentity(x))+'" data-keep="'+i+'" '+(st.excluded[i]?'':'checked')+'><div><strong>'+esc(x.name)+'</strong><small>'+esc([x.imei||x.serial,st.imeiDetails?.get(x.imei)?.storage,st.imeiDetails?.get(x.imei)?.color,st.specs[i]?.grade,({open:'Boîte ouverte',sealed:'Scellée',none:'Sans boîte'})[st.specs[i]?.box],st.specs[i]?.battery!=null?st.specs[i].battery+'%':null].filter(Boolean).join(' · '))+'</small><b>'+esc(st.unpriced[i]?'Prix à préciser':fmt(x.purchase_cost_minor,x.purchase_currency))+'</b></div><details><summary aria-label="Actions">⋯</summary><button type="button" data-spec="'+i+'">Prix / état</button><button type="button" class="secondary" data-buy-action="edit-row">'+t('Destination')+'</button><button type="button" class="secondary" data-buy-action="remove">'+t('Retirer')+'</button></details></article>').join(''):'<p>'+t('Panier vide')+'</p>';
  const totals=new Map();for(const row of rows){for(const [cur,amount] of [[row.purchase_currency,row.purchase_cost_minor],[row.transport_currency,row.transport_cost_minor]])if(BigInt(amount)!==0n||cur===row.purchase_currency)totals.set(cur,(totals.get(cur)||0n)+BigInt(amount));}
  const cur=st.budgetCurrency||st.currency,spent=rows.filter(x=>x.purchase_currency===cur).reduce((sum,x)=>sum+BigInt(x.purchase_cost_minor),0n);let budget=null;try{if(st.budget?.trim())budget=BigInt(amount(st.budget.trim()));}catch{}const remaining=budget===null?null:budget-spent;const progress=budget>0n?Number((spent*100n/budget)>100n?100n:spent*100n/budget):0;
  q('[data-buy-count]').textContent=rows.length+' / '+all.length+' '+t('Articles');q('[data-buy-spent]').textContent=fmt(spent,cur);q('[data-buy-budget]').textContent=budget===null?'—':fmt(budget,cur);q('[data-buy-balance]').textContent=remaining===null?'—':fmt(remaining,cur);q('[data-buy-balance]').classList.toggle('over-budget',remaining!==null&&remaining<0n);q('[data-buy-progress]').style.width=progress+'%';q('.buy-lot-progress').setAttribute('aria-valuenow',String(progress));q('[data-buy-budget-note]').textContent=(st.budget?.trim()&&budget===null?t('Montant incorrect.')+' ':'')+(remaining!==null&&remaining<0n?t('Budget dépassé.')+' ':'')+(rows.some(x=>x.purchase_currency!==cur)?t('Autres devises exclues du budget.')+' ':'')+t('Budget achats uniquement, hors transport.');
  const destinationNote=q('.buy-lot-auto');if(destinationNote)destinationNote.textContent=t('Nouveau lot créé automatiquement à la validation.');
  q('[data-buy-summary]').innerHTML=[...totals].map(([cur,amount])=>tile('Coût total '+cur,fmt(amount,cur),'Achats')).join('');
  const autoCash=cartCash131(st,inputs.ws);for(const note of root.querySelectorAll('[data-buy-auto-cash],[data-fund]'))note.textContent=autoCash?t('Caisse automatique')+' · '+autoCash.currency:t('Aucune caisse compatible.');
   q('[data-buy-action=commit]').disabled=busy||!navigator.onLine||!rows.length||!st.supplier.trim()||!all.every((x,i)=>st.excluded[i]||(!st.unpriced[i]&&groupsValid([x],i)))||st.step!==3||!purchaseEnabled125(st.purchaseCountry)||S.p&&st.settlement==='full'&&!st.fund||(!S.p&&!inputs.ws.some(x=>x.id===st.wallet))||!q('[data-buy-verified]').checked||!!(st.checked127?.length&&rows.some(x=>!st.checked127.includes(String(x.imei||x.serial||''))));
 };
 const append=(lines,quote=null)=>{const added=lines.filter(x=>x.trim()&&!x.trim().startsWith('#'));const next=[...st.rows,...added];parseInvoiceRows(next.join('\n'));st.rows=next;while(st.specs.length<st.rows.length)st.specs.push({});st.quotes.push(...added.map(()=>quote));st.allocations.push(...added.map(()=>null));q('[data-buy-verified]').checked=false;draw();};
 root.addEventListener('input',ev=>{if(ev.target.dataset.buyField){st[ev.target.dataset.buyField]=ev.target.type==='checkbox'?ev.target.checked:ev.target.value;if(ev.target.dataset.buyField==='purchaseCountry'){if(st.rows.length){ev.target.value=st.purchaseCountry=parsedSafe()[0].purchase_currency==='CAD'?'CA':'DZ';notify('Le pays ne peut pas changer après la sélection des téléphones.',true);}else{st.currency=st.budgetCurrency=purchaseCurrency125(st.purchaseCountry)||'CAD';line('currency').value=st.currency;q('[data-buy-field=budgetCurrency]').value=st.currency;st.country=S.p&&st.destination&&st.destination!==S.e?'DZ':st.purchaseCountry;q('[data-buy-field=country]').value=st.country;}}if(ev.target.dataset.buyField==='destination'){st.country=st.destination===S.e?st.purchaseCountry:'DZ';q('[data-buy-field=country]').value=st.country;}q('[data-buy-verified]').checked=false;draw();schedule();}else if(ev.target===line('name')){applyOffer();}else if(ev.target.matches('[data-buy-verified]'))draw();else if(ev.target===line('imei')){for(const k of ['name','storage','color','serial','imei2',...characteristicKeys]){const f=line(k);if(f.dataset.imeiSuggestion===f.value){f.value='';delete f.dataset.imeiSuggestion;}}identity(t('Identifier le téléphone'));}});
 root.addEventListener('click',async ev=>{const b=ev.target.closest('[data-buy-action]');if(!b||busy)return;try{
  const action=b.dataset.buyAction;
  if(action==='save-session'){busy=true;await saveNow();return;}
  if(action==='sessions'||action==='session-messages'){busy=true;await openPurchaseSessions(root,key,st,action==='session-messages',saveNow);return;}
  if(action==='offer'){const f=k=>q('[data-offer='+k+']').value.trim(),name=f('name'),quote=f('quote'),cost=f('cost'),currency=f('currency');if(!name||(!cost&&!quote))throw Error(t('Montant incorrect.'));if(cost)amount(cost);if(quote)amount(quote);const idx=st.offers.findIndex(o=>o.name.toLowerCase()===name.toLowerCase()&&o.currency===currency);const units=f('units');if(units&&(!/^\d+$/.test(units)||+units<1||+units>100))throw Error(t('Quantité incorrecte'));const offer={name,quote,cost,currency,units};if(idx<0)st.offers.push(offer);else st.offers[idx]=offer;schedule(true);return;}
  if(action==='use-offer'){const o=st.offers[Number(b.dataset.offerIndex)];line('name').value=o.name;line('quote').value=o.quote;line('cost').value=o.cost;line('currency').value=o.currency;return;}
  if(action==='remove-offer'){st.offers.splice(Number(b.dataset.offerIndex),1);schedule();return;}
  if(action==='edit-row'){const i=Number(b.closest('[data-index]').dataset.index),x=parsed()[i];await editPurchaseRow(st,i,x,inputs.destinations,()=>{q('[data-buy-verified]').checked=false;draw();schedule();});return;}
  if(action==='scan'||action==='scan2'){if(q('[data-device-photo]').disabled)throw Error(t('Lecture en cours.'));const target=action==='scan'?'imei':'imei2';if(target==='imei'&&line('imei').value)throw Error(t('Termine cet article avant de scanner le suivant.'));if(target==='imei2'&&(!line('imei').value||line('imei2').value))throw Error(t('Vérifie les deux IMEI.'));busy=true;const scanned=await scanCode({imeiOnly:true,details:true}),value=scanned?.code;if(value&&root.isConnected&&cartScope()===key){if(!/^\d{15}$/.test(value))throw Error(t('IMEI invalide.'));if([line('imei').value,line('imei2').value].includes(value))throw Error(t('Deux IMEI différents sont requis.'));if(parsedSafe().some(x=>x.imei===value||x.attributes.imei2===value))throw Error(t('IMEI déjà dans le panier.'));line(target).value=value;if(target==='imei'){fillScanDetails(line,scanned.details);if(!line('name').value)await identify(value);applyOffer();}}}
  else if(action==='identify'){if(q('[data-device-photo]').disabled)throw Error(t('Lecture en cours.'));busy=true;await identify(line('imei').value.trim());}
  else if(action==='reset'){if(q('[data-device-photo]').disabled)throw Error(t('Lecture en cours.'));reset();}
  else if(action==='add'){if(q('[data-device-photo]').disabled)throw Error(t('Lecture en cours.'));const x=k=>line(k).value.trim();const values=['name','category','imei','serial','qty','cost','currency','transport','transportCurrency','imei2'].map(x);if(values.some(v=>/[;\r\n]/.test(v)))throw Error(t('Supprime les points-virgules des champs.'));const quote=x('quote')?amount(x('quote')):null;const spec=checkedCharacteristics(Object.fromEntries(characteristicKeys.map(k=>[k,x(k)])));const index=st.rows.length;append([values.join(';')],quote);st.specs[index]=spec;st.imeiDetails??=new Map();if(x('imei'))st.imeiDetails.set(x('imei'),clean({storage:x('storage'),color:x('color')}));st.currency=x('currency');reset();schedule();if(st.nextScan)setTimeout(()=>{if(root.isConnected&&cartScope()===key)q('[data-buy-action=scan]').click();},100);else q('[data-buy-action=scan]').focus();}
  else if(action==='remove'){const index=Number(b.closest('[data-index]').dataset.index),row=parsed()[index];for(const list of [st.specs,st.excluded,st.unpriced])list.splice(index,1);st.rows.splice(index,1);st.checked127=st.checked127?.filter(v=>v!==String(row.imei||row.serial||''));st.quotes.splice(index,1);st.allocations.splice(index,1);schedule();st.imeiDetails?.delete(row.imei);q('[data-buy-verified]').checked=false;draw();}
  else if(action==='read'){busy=true;const file=q('[data-buy-file]').files[0];if(!file)throw Error(t('Choisis un fichier.'));const lines=file.name.toLowerCase().endsWith('.pdf')?suggestRows(await extractPDF(file),st.currency):file.size<=500000?await file.text():null;if(lines===null)throw Error(t('Fichier trop grand.'));q('[data-buy-import]').value=lines;}
  else if(action==='append'){append(q('[data-buy-import]').value.split(/\r?\n/));q('[data-buy-import]').value='';schedule();}
  else if(action==='commit'){if(b.disabled||!owner()||cartScope()!==key)return;if(q('[data-device-photo]').disabled)throw Error(t('Lecture en cours.'));if(line('imei').value||line('name').value||line('cost').value)throw Error(t('Termine cet article avant de scanner le suivant.'));const items=parsed().map((x,i)=>({...x,attributes:{...x.attributes,...st.imeiDetails?.get(x.imei),...st.specs[i],commercial_country:allocation(i).country}})).filter((_,i)=>!st.excluded[i]);if(st.checked127?.length&&items.some(x=>!st.checked127.includes(String(x.imei||x.serial||''))))throw Error(t('Termine la vérification.'));if(!items.length||items.some(x=>BigInt(x.transport_cost_minor)!==0n))throw Error('Vérifie la sélection, sans transport.');if(!S.p&&items.some(x=>x.purchase_currency!==inputs.ws.find(w=>w.id===st.wallet)?.currency))throw Error(t('La devise des achats doit correspondre à la caisse.'));if(!S.p&&items.some(x=>BigInt(x.transport_cost_minor)!==0n))throw Error(t('Enregistre le transport personnel séparément.'));if(!confirm(t('Confirmer définitivement les achats ?')))return;busy=true;root.inert=true;if(st.pendingFinalize){const prior=await rpc('purchase.session.get',{...context(),session_id:st.sessionId});if(prior.status==='completed'){S.purchaseCarts.delete(key);if(cartScope()===key){notify(t('Achats enregistrés.'));tabState.set('Achats','Historique');await render();}return;}st.pendingFinalize=null;}const grouped=new Map();items.forEach((item,i)=>{const dest=S.p?allocation(st.rows.map((_,j)=>j).filter(j=>!st.excluded[j])[i]).destination:null;const group=grouped.get(dest)||{supplier:st.supplier.trim(),invoice_reference:st.reference.trim(),wallet_id:S.p?null:st.wallet,destination_enterprise_id:dest,items:[]};group.items.push(item);grouped.set(dest,group);});await saveNow();const payload={...context(),purchase_country:st.purchaseCountry,session_id:st.sessionId,revision:st.revision,settlement:st.settlement||'later',fund:st.fund||null,groups:[...grouped.values()]};st.pendingFinalize=payload;const result=await mutations('purchase.session.finalize',payload,st.sessionId);if(result){S.purchaseCarts.delete(key);if(cartScope()===key){S.lot=result.groups?.length===1?result.groups[0].lot_id||'':'';notify(t('Achats enregistrés.')+' '+items.length);if(S.lot){S.page='Lots';S.lotScrollTop=true;tabState.set('Lots','Suivi');}else tabState.set('Achats','Historique');await render();}}}
  msg('');
 }catch(err){msg(err.message);notify(err.message,true);}finally{busy=false;root.inert=false;draw();}});
 journey97(root,st,{draw,save:schedule,append,line,parsed:parsedSafe,reset,key});draw();
 if(S.resume127&&root.isConnected)openPurchaseSessions(root,key,st,false,saveNow);
}
Object.assign(AR,{
 'Acheter ce modèle':'شراء جهاز من نفس الطراز','Entrées en stock':'الأجهزة المضافة','Voir la fiche':'عرض البطاقة',
 'Vendre ou réserver':'بيع أو حجز','Finaliser la vente':'إتمام البيع','Voir la vente':'عرض البيع',
 'Scanner pour vendre':'مسح للبيع','Scanner IMEI 1':'مسح IMEI 1','Scanner IMEI 2':'مسح IMEI 2',
 'Consulter les coûts':'عرض التكاليف','Voir le lot':'عرض الشحنة','Demander une correction':'طلب تصحيح',
 'Annuler cette vente':'إلغاء هذا البيع','Confirmer la demande':'تأكيد الطلب','Confirmer l’annulation':'تأكيد الإلغاء',
 'En stock depuis':'تاريخ الإضافة','Modifier la fiche':'تعديل البطاقة','Nouveau prix de vente':'سعر البيع الجديد',
 'Deux IMEI différents sont requis.':'يجب أن يكون الرقمان مختلفين.','IMEI invalide.':'رقم IMEI غير صالح.',
 'Choisis un magasin avant l’achat.':'اختر المتجر قبل الشراء.','Vérifie la caisse et la devise.':'تحقق من الصندوق والعملة.',
 'Confirmer l’achat':'تأكيد الشراء','Réinitialiser la recherche':'إعادة ضبط البحث'
});
const deviceLink=(id,label)=>'<button type="button" class="secondary" data-device="'+esc(id)+'">'+esc(t(label))+'</button>';
const salesIdentity=x=>(x.devices||[]).map(i=>[i.name,i.imei||i.serial].filter(Boolean).join(' · ')).join(' / ')||x.id?.slice(0,8)||'';
function stockLookup(code='',id=''){
 S.openMatch=false;S.stockSearch=code.trim();S.device=id;S.stockFilter=code?'all':'';S.stockCategory=S.stockDestination=S.stockStore='';S.stockGroupKey=null;S.stockGrouped=!code;
 S.pages.delete(pageKey('inventory'));tabState.set('Stock','Stocks');S.page='Stock';
}
function buyAgain(i){
 // Never copy a device identifier, cost, store or payment from a prior purchase.
 S.catalogChoice={name:i.name,category:i.category,tracking:i.tracking,attributes:{color:i.attributes?.color,storage:i.attributes?.storage}};
 tabState.set('Achats','Achat unitaire');goPage('Achats');
}
Object.assign(AR,{
 'Rechercher ou créer':'بحث أو إضافة','Nom ou téléphone':'الاسم أو الهاتف','Nouveau client':'زبون جديد',
 'Client obligatoire':'الزبون إلزامي','Client facultatif':'الزبون اختياري','Téléphone':'الهاتف','Adresse':'العنوان',
 'Pièce d’identité (4 derniers caractères)':'وثيقة الهوية (آخر 4 رموز)','Compléter la fiche':'إكمال البطاقة',
 'Informations obligatoires':'المعلومات المطلوبة','Règles du magasin':'قواعد المتجر','Enregistrer les règles':'حفظ القواعد',
 'Nom obligatoire pour toute fiche client.':'الاسم إلزامي لكل زبون مسجل.',
 'Client obligatoire pour une réservation, un crédit ou plusieurs articles.':'الزبون إلزامي للحجز أو البيع بالتقسيط أو شراء عدة منتجات.',
 'Facultatif pour un article payé intégralement.':'اختياري لمنتج واحد مدفوع بالكامل.',
 'Aucun client trouvé':'لم يتم العثور على زبون','Rechercher un client':'البحث عن زبون','Liste limitée à 50 résultats. Précise la recherche.':'تم عرض 50 نتيجة. حدّد البحث.',
 'Réinitialiser':'إعادة الضبط','Clients':'الزبائن'
});
const clientFields={phone:'Téléphone',address:'Adresse',doc4:'Pièce d’identité (4 derniers caractères)'};
const clientText=c=>c.name+' · '+(c.suffix?'••'+c.suffix:c.id.slice(0,6));
const clientOptions=rows=>rows.map(c=>option(c.id,clientText(c)));
const clientButton=(label='Rechercher ou créer',ctx=context())=>'<button type="button" class="secondary client-open" data-client-context="'+esc(JSON.stringify(ctx))+'">'+uiIcon('Entreprises')+esc(t(label))+'</button>';
function clientSelector(rows,required=false,ctx=context()){
 return '<div class="client-picker">'+selectMarkup('customer_id',required?'Client obligatoire':'Client facultatif',clientOptions(rows),'',required)+clientButton('Rechercher ou créer',ctx)+'</div>';
}
function clientSection(rules){
 const info='<p>'+esc(t('Client obligatoire pour une réservation, un crédit ou plusieurs articles.'))+' '+esc(t('Facultatif pour un article payé intégralement.'))+'</p>';
 const settings=owner()?'<details class="device-action"><summary><span>'+esc(t('Règles du magasin'))+' · '+esc(stores.find(x=>x.id===S.s)?.name)+'</span></summary><p>'+esc(t('Nom obligatoire pour toute fiche client.'))+'</p>'+
  form('Enregistrer les règles',Object.entries(clientFields).map(([key,label])=>'<label class="inline-check client-rule-check"><input type="checkbox" name="'+key+'" '+(rules[key]?'checked':'')+'><span>'+esc(t(label))+'</span></label>').join(''),
    (d,k)=>mutations('client.rules.set',{enterprise_id:S.e,store_id:S.s,...Object.fromEntries(Object.keys(clientFields).map(key=>[key,d[key]==='on']))},k))+'</details>':'';
 return section('Client',info+clientButton('Rechercher un client')+settings);
}
async function openClients(button){
 const scope=cartScope(),ctx=button.dataset.clientContext?JSON.parse(button.dataset.clientContext):context();
 const select=button.closest('.client-picker')?.querySelector('select');
 const dialog=document.createElement('dialog');dialog.className='client-dialog';
 dialog.setAttribute('aria-labelledby','client-heading');
 dialog.innerHTML='<div class="toolbar"><h2 id="client-heading">'+esc(t('Clients'))+'</h2><button type="button" class="secondary" data-close>'+esc(t('Fermer'))+'</button></div>'+
  '<form data-find>'+field('query','Nom ou téléphone','search','',false,'maxlength="120" autocomplete="off"')+'<button>'+esc(t('Rechercher'))+'</button></form>'+
  '<p role="alert" class="form-error" hidden></p><div data-matches></div><button type="button" data-new>'+esc(t('Nouveau client'))+'</button><div data-editor></div>';
 const q=selector=>dialog.querySelector(selector),error=message=>{q('[role=alert]').hidden=!message;q('[role=alert]').textContent=message;};
 const valid=()=>dialog.open&&button.isConnected&&scope===cartScope();
 const editor=q('[data-editor]'),matches=q('[data-matches]'),search=q('[name=query]');
 let request=0,rules={},busy=false;
 document.body.append(dialog);dialog.onclose=()=>dialog.remove();q('[data-close]').onclick=()=>dialog.close();
 dialog.showModal();
 const choose=c=>{
  if(!valid())return;
  for(const list of $('main').querySelectorAll('.client-picker select')){
   if(list.closest('.client-picker')?.querySelector('.client-open')?.dataset.clientContext!==button.dataset.clientContext)continue;
   const opt=Array.from(list.options).find(o=>o.value===c.id)||new Option(clientText(c),c.id);
   opt.textContent=clientText(c);if(!opt.parentNode)list.add(opt);
  }
  if(select){select.value=c.id;select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));}
  else notify(clientText(c));
  dialog.close();
 };
 const showEditor=c=>{
  if(!valid()||busy)return;
  ++request;error('');matches.replaceChildren();
  const text=search.value.trim(),isPhone=/^[+()0-9 .-]+$/.test(text);
  const input=(key,type,extra)=>c&&!c['need_'+key]?'':field(key,clientFields[key]+(rules[key]?' *':''),type,key==='phone'&&!c&&isPhone?text:'',!!rules[key],extra);
  editor.innerHTML='<form data-save><h3>'+esc(t(c?'Compléter la fiche':'Nouveau client'))+'</h3>'+
   (c?'<strong>'+esc(clientText(c))+'</strong>':field('name','Nom','text',isPhone?'':text,true,'maxlength="120"'))+
   input('phone','tel','maxlength="24"')+input('address','text','maxlength="240"')+
   (rules.doc4?input('doc4','text','maxlength="4" pattern="[a-zA-Z0-9]{4}" autocomplete="off"'):'')+
   '<button type="submit">'+esc(t(c?'Enregistrer':'Créer un client'))+'</button></form>';
  const f=q('[data-save]');f.querySelector('input')?.focus();
  f.onsubmit=async ev=>{
   ev.preventDefault();if(busy||!valid())return;
   busy=true;error('');f.querySelector('button').disabled=true;
   try{const d=Object.fromEntries(new FormData(f));const result=await mutations('client.save',{...ctx,...d,customer_id:c?.id},crypto.randomUUID());if(result)choose(result);}
   catch(e){error(e.message);}finally{busy=false;f.querySelector('button').disabled=false;}
  };
 };
 const find=async()=>{
  if(busy)return;
  const seq=++request;editor.replaceChildren();matches.replaceChildren();error('');
  try{
   const rows=await read('client.search',{...ctx,search:search.value.trim()});
   if(!valid()||seq!==request)return;
   for(const c of rows){
    const incomplete=Object.keys(clientFields).some(k=>c['need_'+k]);
    const b=document.createElement('button');b.type='button';b.className='secondary';
    b.textContent=clientText(c)+(incomplete?' · '+t('Compléter la fiche'):'');
    b.onclick=()=>incomplete?showEditor(c):choose(c);matches.append(b);
   }
   if(!rows.length)matches.textContent=t('Aucun client trouvé');
   if(rows.length===50)matches.append(document.createTextNode(t('Liste limitée à 50 résultats. Précise la recherche.')));
  }catch(e){if(seq===request)error(e.message);}
 };
 q('[data-new]').disabled=true;q('[data-find] button').disabled=true;
 q('[data-find]').onsubmit=ev=>{ev.preventDefault();find();};
 q('[data-new]').onclick=()=>showEditor(null);
 try{
  rules=await read('client.rules',ctx);
  if(!valid())return;
  q('[data-new]').disabled=false;q('[data-find] button').disabled=false;
  await find();
 }catch(e){error(e.message);}
}

let imeiAuto=null;const imeiLookups=new Map();
const imeiSettingsButton=()=>'<button type="button" class="secondary" data-imei-setup>iFreeiCloud</button>';
async function imeiApi(data){
 const r=await fetch(URL_BASE+'/functions/v1/stock-phone-imei',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+await token(),'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(95000),cache:'no-store'});
 const j=await r.json();if(!r.ok)throw Error(j.error||'iFreeiCloud indisponible');return j;
}
async function openImeiSettings(){
 if(!owner()||!S.session||document.querySelector('.imei-settings-dialog'))return;
 const account=S.home.account_id,d=document.createElement('dialog');d.className='scanner-dialog imei-settings-dialog';
 d.innerHTML='<div class="scanner-head"><h2>iFreeiCloud</h2><button type="button" class="secondary" data-close>×</button></div><p data-info role="status"></p><form><label>Clé API existante<input type="password" name="key" autocomplete="off" required></label><button type="submit">Connecter</button></form><label>Service payant<select data-service></select></label><button type="button" data-enable disabled>Activer pour cette session</button><button type="button" class="secondary" data-disable>Désactiver</button><p><a href="https://api.ifreeicloud.co.uk/setup/services" target="_blank" rel="noopener noreferrer">iFreeiCloud API</a></p>';
 document.body.append(d);d.onclose=()=>d.remove();d.querySelector('[data-close]').onclick=()=>d.close();d.showModal();
 const q=s=>d.querySelector(s),info=q('[data-info]'),select=q('[data-service]'),enable=q('[data-enable]');let services=[];
 const draw=r=>{services=r.services||[];select.replaceChildren();for(const s of services){const o=document.createElement('option');o.value=String(s.id);o.textContent=s.label+' · '+s.price;select.append(o);}enable.disabled=!services.length;info.textContent=services.length?'iFreeiCloud connecté · '+services.length+' services':'iFreeiCloud : clé non configurée';};
 q('form').onsubmit=async e=>{e.preventDefault();const k=e.target.elements.key,b=e.target.querySelector('button');b.disabled=true;try{imeiAuto=null;draw(await imeiApi({action:'configure',apiKey:k.value.trim()}));}catch(err){info.textContent=err.message;}finally{k.value='';b.disabled=false;}};
 q('[data-disable]').onclick=()=>{imeiAuto=null;d.close();};
 enable.onclick=()=>{const s=services.find(x=>String(x.id)===select.value);if(!s||S.home.account_id!==account)return;if(!confirm('Activer les vérifications automatiques au tarif affiché ?\n'+s.label+' · '+s.price))return;imeiAuto={account,service:s.id,expectedPrice:s.price};d.close();notify('iFreeiCloud · '+s.price);const f=$('main').querySelector('[data-buy-scan=imei]')?.form;if(f&&f.elements.imei.value){const c=f.elements.imei.value,scope=cartScope();void identifyPurchase(c,k=>f.elements[k],()=>f.isConnected&&cartScope()===scope&&f.elements.imei.value===c);}};
 try{draw(await imeiApi({action:'list'}));}catch(e){info.textContent=e.message;}
}
async function identifyPurchase(imei,fields,valid,report=notify){
 if(!/^\d{15}$/.test(imei)||!valid())return;
 const account=S.home.account_id,auto=imeiAuto?.account===account?imeiAuto:null;
 report('Identification en cours…');
 const key=JSON.stringify([account,imei,auto?.service??null]);let task=imeiLookups.get(key);
 if(!task){task=(async()=>{
  let details=null,paidError='';if(auto){try{const r=await imeiApi({action:'check',imei,service:auto.service,expectedPrice:auto.expectedPrice});details=r.details;}catch(e){paidError=e.message;}}
  let tac=null;if(!details?.model){try{const m=await import('./tac.mjs');tac=await m.lookupDeviceByImei(imei);}catch{}}
  return {details,tac,paidError};
 })();imeiLookups.set(key,task);}
 const {details,tac,paidError}=await task;if(!valid())return;
 const set=(k,v)=>{const f=fields(k);if(f&&v&&(!f.value.trim()||f.dataset.imeiSuggestion===f.value)){f.value=String(v);f.dataset.imeiSuggestion=f.value;}};
 const model=details?.model||tac?.model,brand=details?.brand||tac?.brand;
 const name=model?(brand&&!/^apple$/i.test(brand)&&!model.toLowerCase().startsWith(brand.toLowerCase())?brand+' '+model:model):'';
 set('name',name);set('storage',details?.capacity);set('color',details?.color);set('serial',details?.serial);for(const [k,v] of Object.entries(normalizeDeviceSpecs(details||{})))if(characteristicKeys.includes(k))set(k,v);
 if(details){const other=[details.imei,details.imei2].find(v=>v&&v!==imei&&/^\d{15}$/.test(v));if(fields('imei')?.value===imei)set('imei2',other);}
 report((details&&Object.keys(details).length?'Caractéristiques reçues de iFreeiCloud.':tac?'Identification TAC : vérifie le modèle sur la boîte.':'Aucune caractéristique trouvée.')+(paidError?' '+paidError:''));
}


function parseBoxText(raw) {
  const text=String(raw||'').normalize('NFKC').replace(/[ \t]+/g,' ').replace(/[\u2010-\u2015]/g,'-');
  const imeis=[...new Set([...text.matchAll(/(?<!\d)(?:\d[ \t-]?){14}\d(?!\d)/g)].map(m=>m[0].replace(/\D/g,'')).filter(v=>v.length===15&&[...v].reduce((sum,c,i)=>{const n=Number(c)*(i%2?2:1);return sum+(n>9?n-9:n)},0)%10===0))];
  const modelMatches=[...text.matchAll(/\biPhone\s+(?:(?:\d{1,2})(?:\s*(?:Pro\s*Max|Pro|Plus|mini|e|s))?|Air|SE|XS(?:\s*Max)?|XR|X)\b/gi)].map(m=>m[0].replace(/\s+/g,' ').replace(/^iphone/i,'iPhone').replace(/\bpro\s*max\b/gi,'Pro Max').replace(/\bpro\b/gi,'Pro').replace(/\bplus\b/gi,'Plus').replace(/\bair\b/gi,'Air').replace(/\bse\b/gi,'SE').replace(/\b(?:xs|xr|x)\b/gi,s=>s.toUpperCase()));
  const models=[...new Set(modelMatches)];
  const capacityText=text.split(/\r?\n/).filter(l=>!/available|disponible|remaining|used|utilis[ée]/i.test(l)).join('\n');
  const capacities=[...new Set([...capacityText.matchAll(/\b(16|32|64|128|256|512|1024|2048|1|2)\s*(GB|GO|TB|TO)\b/gi)].map(m=>{const n=Number(m[1]);return /t/i.test(m[2])?([1,2].includes(n)?n+' To':''):([1,2].includes(n)?'':n>=1024?n/1024+' To':n+' Go');}).filter(Boolean))];
  const colors=[
    ['Desert Titanium','Titane désert','desert titanium|titane d[ée]sert'],
    ['Natural Titanium','Titane naturel','natural titanium|titane naturel'],
    ['Black Titanium','Titane noir','black titanium|titane noir'],
    ['White Titanium','Titane blanc','white titanium|titane blanc'],
    ['Blue Titanium','Titane bleu','blue titanium|titane bleu'],
    ['Sierra Blue','Bleu alpin','sierra blue|bleu alpin'],
    ['Alpine Green','Vert alpin','alpine green|vert alpin'],
    ['Midnight Green','Vert nuit','midnight green|vert nuit'],
    ['Pacific Blue','Bleu pacifique','pacific blue|bleu pacifique'],
    ['Deep Purple','Violet intense','deep purple|violet intense'],
    ['Space Black','Noir sidéral','space black|noir sid[ée]ral'],
    ['Space Gray','Gris sidéral','space gr[ae]y|gris sid[ée]ral'],
    ['Cosmic Orange','Orange cosmique','cosmic orange|orange cosmique'],
    ['Deep Blue','Bleu profond','deep blue|bleu profond'],
    ['Sky Blue','Bleu ciel','sky blue|bleu ciel'],
    ['Sage','Sauge','sage|sauge'],['Lavender','Lavande','lavender|lavande'],
    ['Ultramarine','Outremer','ultramarine|outremer'],['Teal','Sarcelle','teal|sarcelle'],
    ['Midnight','Minuit','midnight|minuit'],['Starlight','Lumière stellaire','starlight|lumi[èe]re stellaire'],
    ['Black','Noir','black|noir'],['White','Blanc','white|blanc'],['Silver','Argent','silver|argent'],
    ['Gold','Or','gold|dor[ée]|or'],['Pink','Rose','pink|rose'],['Blue','Bleu','blue|bleu'],
    ['Green','Vert','green|vert'],['Purple','Violet','purple|violet'],['Yellow','Jaune','yellow|jaune'],
    ['Red','Rouge','red|rouge'],['Orange','Orange','orange']
  ];
  // Look only around an iPhone description or an explicit colour label, not regulatory prose.
  const lines=text.split(/\r?\n/);
  const description=lines.flatMap((line,i)=>/\biPhone\b/i.test(line)||/\b(?:colou?r|couleur)\s*[:=]/i.test(line)||/\b(?:GB|GO|TB|TO)\b/i.test(line)?[line,lines[i+1]||'']:[]).join('\n');
  let remaining=description;const colorMatches=[];
  for(const [en,fr,pattern] of colors){
    const re=new RegExp('\\b(?:'+pattern+')\\b','gi');
    if(re.test(remaining)){colorMatches.push(fr);remaining=remaining.replace(re,' ');}
  }
  const serials=[...new Set([...text.matchAll(/(?:^|\n)\s*(?:serial(?:\s*(?:no\.?|number))?|s\/n|num[ée]ro\s+de\s+s[ée]rie)\s*[:#]?\s*([A-Z0-9]{8,12})\b/gi)].map(m=>m[1].toUpperCase()).filter(s=>/[A-Z]/.test(s)&&/\d/.test(s)))];
  return {...normalizeDeviceSpecs(text),imei:imeis[0]||'',imei2:imeis[1]||'',ambiguousImei:imeis.length>2,brand:models.length?'Apple':'',model:models.length===1?models[0]:'',capacity:capacities.length===1?capacities[0]:'',color:colorMatches.length===1?colorMatches[0]:'',serial:serials.length===1?serials[0]:''};
}

let ocrLoad;
async function readDevicePhoto(file,progress){
 if(!globalThis.Tesseract){ocrLoad??=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';script.onload=resolve;script.onerror=()=>{script.remove();reject(Error('OCR indisponible'));};document.head.append(script);}).catch(e=>{ocrLoad=null;throw e;});await ocrLoad;}
 const worker=await globalThis.Tesseract.createWorker('eng+fra',1,{logger:m=>{if(m.status==='recognizing text')progress(Math.round(m.progress*100));}});
 try{return parseBoxText((await worker.recognize(file)).data.text);}finally{await worker.terminate();}
}
function bindDevicePhoto(){
 for(const b of $('main').querySelectorAll('[data-device-photo]'))b.onclick=()=>{
 const root=b.closest('#purchase-cart')||b.form;if(!root)return;
 const get=k=>root.id==='purchase-cart'?root.querySelector('[data-buy-line='+k+']'):root.elements[k];
 const fields=['name','storage','color','imei','imei2','serial',...characteristicKeys];const before=fields.map(k=>get(k)?.value||'');const scope=cartScope();
 const file=document.createElement('input');file.type='file';file.accept='image/*';file.setAttribute('capture','environment');
 file.onchange=async()=>{const photo=file.files?.[0];if(!photo)return;b.disabled=true;const label=b.textContent;
 try{const d=await readDevicePhoto(photo,n=>b.textContent='Lecture '+n+' %');
 if(!root.isConnected||cartScope()!==scope||fields.some((k,i)=>(get(k)?.value||'')!==before[i]))return;
 if(d.ambiguousImei)throw Error('Plusieurs appareils détectés. Photographier un seul téléphone.');
 if(before[3]&&d.imei&&![d.imei,d.imei2].includes(before[3]))throw Error('IMEI différent du téléphone en cours.');
 const values={...d,name:d.model||d.name,storage:d.capacity||d.storage,color:d.color,imei:d.imei,imei2:d.imei2,serial:d.serial};
 if(before[3]===d.imei2){values.imei=d.imei2;values.imei2=d.imei;}
 const additions=fields.filter(k=>values[k]&&get(k)&&!get(k).value);
 if(!additions.length){notify('Aucune nouvelle information lisible.');return;}
 if(!confirm('Vérifie les informations lues avant de les appliquer :\n'+additions.map(k=>values[k]).join('\n')))return;
 for(const k of additions)get(k).value=values[k];
 notify('Informations lues gratuitement. Vérifie les champs avant achat.');
 }catch(e){notify(e.message,true);}finally{b.disabled=false;b.textContent=label;}};
 file.click();
 };
}

function bindCommerce(){
 bindDevicePhoto();
 for(const b of $('main').querySelectorAll('[data-rescan-device]'))b.onclick=async()=>{
  const item=S.stockPageRows?.find(x=>x.id===S.device),scope=cartScope();if(!item)return;
  const scan=await scanCode({details:true});if(!scan||!b.isConnected||scope!==cartScope()||S.device!==item.id)return;
  if(!identityMatches(item,scan.code))return notify('Le code ne correspond pas à ce téléphone.',true);
  const values=scan.details||{};if(!Object.keys(values).some(k=>['name','storage','color',...characteristicKeys].includes(k)))return notify('Aucune caractéristique présente dans ce code.',true);
  if(!confirm('Appliquer les caractéristiques lues ? Vérifie-les avant d’enregistrer.'))return;
  fillScanDetails(k=>['name','storage','color',...characteristicKeys].includes(k)?b.form.elements[k]:null,values,true);
 };

 for(const b of $('main').querySelectorAll('[data-imei-setup]'))b.onclick=openImeiSettings;
 for(const input of $('main').querySelectorAll('[data-buy-scan=imei]')){const f=input.form,scope=cartScope();f.elements.imei.onchange=()=>{const code=f.elements.imei.value;for(const k of ['name','storage','color','serial','imei2',...characteristicKeys]){const x=f.elements[k];if(x?.dataset.imeiSuggestion===x?.value&&x){x.value='';delete x.dataset.imeiSuggestion;}}void identifyPurchase(code,k=>f.elements[k],()=>f.isConnected&&cartScope()===scope&&f.elements.imei.value===code);};}
 if(S.page==='Achats'&&S.catalogChoice?.scanIdentity?.kind==='imei'){const f=$('main').querySelector('[data-buy-scan=imei]')?.form;if(f){const code=f.elements.imei.value,scope=cartScope();if(code&&S.catalogChoice.scanIdentity.details)for(const k of ['name','storage','color','serial','imei2',...characteristicKeys])if(f.elements[k]?.value)f.elements[k].dataset.imeiSuggestion=f.elements[k].value;if(code&&!f.elements.name.value)void identifyPurchase(code,k=>f.elements[k],()=>f.isConnected&&cartScope()===scope&&f.elements.imei.value===code);}}
 for(const b of $('main').querySelectorAll('.client-open'))b.onclick=()=>openClients(b);
 for(const b of $('main').querySelectorAll('[data-device]'))b.onclick=async()=>{
  const id=b.dataset.device;
  if(S.page==='Stock')S.device=id;else stockLookup(id,id);
  await render();
  if(!$('device-window'))$('device-close')?.closest('section')?.scrollIntoView({block:'start'});
 };
 for(const b of $('main').querySelectorAll('[data-buy-scan]'))b.onclick=async()=>{
  const key=cartScope(),scanned=await scanCode({imeiOnly:true,details:true}),code=scanned?.code;
  if(!code||key!==cartScope()||!b.isConnected)return;
  if(!/^\d{15}$/.test(code))return notify(t('IMEI invalide.'),true);
  const f=b.form.elements;
  if(b.dataset.buyScan==='imei'&&f.imei.value&&f.imei.value!==code)return notify('Efface la fiche avant de scanner un autre téléphone.',true);
  if(code===f[b.dataset.buyScan==='imei'?'imei2':'imei'].value)return notify(t('Deux IMEI différents sont requis.'),true);
  f[b.dataset.buyScan].value=code;
  if(b.dataset.buyScan==='imei'){fillScanDetails(k=>f[k],scanned.details);if(f.name.value)return;}
  if(b.dataset.buyScan==='imei'||!f.imei.value)await identifyPurchase(code,k=>f[k],()=>b.isConnected&&key===cartScope()&&f[b.dataset.buyScan].value===code);
 };
 const repeat=$('buy-again');if(repeat)repeat.onclick=()=>buyAgain(JSON.parse(repeat.dataset.model));
 const scan=$('sell-scan');if(scan)scan.onclick=async()=>{
  const code=await scanCode();if(!code||!scan.isConnected)return;
  stockLookup(code);S.openMatch=true;await render();
  if(!$('device-window'))$('device-close')?.closest('section')?.scrollIntoView({block:'start'});
 };
}
function saleActions(i,s,paid,check,panel,ctx=context()){
 const receipt=btn('Imprimer reçu',()=>{check();printReceipt({...s,paid_minor:String(paid),product:i.name+' · '+deviceIdentity(i)});});
 if(!owner()||ctx.enterprise_id!==S.e||ctx.store_id!==S.s||BigInt(s.written_off_minor||0))return receipt;
 const correction=S.p?panel('Demander une correction',form('Confirmer la demande',
  coin('new_amount','Nouveau prix de vente','')+field('due_date','Échéance','date',s.due_date||'',false)+note('reason','Motif',true),(d,k)=>{
   check();const v=amount(d.new_amount);
   if(BigInt(v)<paid||BigInt(v)===BigInt(s.total_minor)||!d.reason.trim())throw Error(t('Montant incorrect.'));
   if(BigInt(v)>paid&&!d.due_date)throw Error(t('Échéance'));
   return request('correct_sale',{sale_id:s.id,party_id:S.e,new_amount_minor:v,due_date:d.due_date,schedule:[],reason:d.reason.trim()},k);
  }),'Confirmations'):'';
 return receipt+correction+panel('Annuler cette vente',form(S.p?'Demander confirmation':'Confirmer l’annulation',
  '<p>'+esc(i.name)+' · '+esc(i.imei||i.serial)+' · '+esc(fmt(s.total_minor,s.currency))+'</p>',(_,k)=>{
   check();if(!confirm(t('Annuler cette vente')+' ? '+deviceIdentity(i)))return null;
   return S.p?request('cancel_sale',{sale_id:s.id,party_id:S.e},k):mutations('sale.cancel_personal',{enterprise_id:S.e,sale_id:s.id},k);
  }),'Historique');
}
Object.assign(AR,{'Batterie (%)':'البطارية (%)','Non renseigné':'غير محدد','Scanner les caractéristiques':'مسح مواصفات الهاتف'});
const characteristicKeys=['grade','battery','cycles','box','condition','replacement'];
function characteristicFields(a={},cart=false){
 const input=(k,label,extra='')=>'<label>'+esc(t(label))+'<input '+(cart?'data-buy-line':'name')+'="'+k+'" value="'+esc(a[k]??'')+'" '+extra+'></label>';
 const sel=(k,label,opts)=>'<label>'+esc(t(label))+'<select '+(cart?'data-buy-line':'name')+'="'+k+'"><option value="">—</option>'+opts.map(([v,l])=>'<option value="'+esc(v)+'" '+(String(a[k]??'')===v?'selected':'')+'>'+esc(t(l))+'</option>').join('')+'</select></label>';
 return sel('grade','Grade',['A+','A','B','C'].map(v=>[v,v]))+input('battery','Batterie (%)','type="number" min="0" max="100" step="1"')+input('cycles','Cycles','type="number" min="0" max="999999" step="1"')+sel('box','Boîte',[['sealed','Scellée'],['open','Ouverte'],['none','Sans boîte']])+sel('condition','État du téléphone',['Neuf','Occasion','Reconditionné','À réparer'].map(v=>[v,v]))+sel('replacement','Batterie remplacée',[['yes','Oui'],['no','Non']]);
}
function checkedCharacteristics(d){
 const out={};for(const k of characteristicKeys){const v=String(d[k]??'').trim();if(v)out[k]=v;}
 if(out.battery&&!/^\d{1,3}$/.test(out.battery)||Number(out.battery)>100||out.cycles&&!/^\d{1,6}$/.test(out.cycles))throw Error('Batterie ou cycles invalides.');
 if(out.box==='sealed'&&(out.battery||out.cycles||out.replacement))throw Error('Batterie non vérifiable sur une boîte scellée.');
 return out;
}
function fillScanDetails(fields,details={},overwrite=false){
 for(const k of ['name','storage','color','serial','imei2',...characteristicKeys]){
  const f=fields(k),v=details[k];if(f&&v!=null&&v!==''&&(overwrite||!f.value.trim())){f.value=String(v);f.dataset.imeiSuggestion=f.value;}
 }
}
function purchaseForm(lots,ws){
 const scan=name=>'<button class="secondary" data-buy-scan="'+name+'" type="button">'+uiIcon('Scanner')+esc(t(name==='imei'?'Scanner IMEI 1':'Scanner IMEI 2'))+'</button>';
 const key=cartScope();
 return form('Confirmer l’achat',countryInput125(purchaseDefault125())+field('name','Produit','text',S.catalogChoice?.name||'')+field('category','Catégorie','text',S.catalogChoice?.category||'Téléphone',true,'list="predefined-categories"')+'<datalist id="predefined-categories">'+['Téléphone','Ordinateur portable','Tablette','Accessoire','Pièce détachée','Autre'].map(x=>'<option value="'+esc(x)+'">').join('')+'</datalist>'+selectMarkup('tracking','Suivi',[option('serial','IMEI / série'),option('quantity','Quantité')],S.catalogChoice?.tracking||'serial')+field('imei','IMEI 1','text',S.catalogChoice?.scanIdentity?.kind==='imei'?S.catalogChoice.scanIdentity.code:'',false,'inputmode="numeric" maxlength="15" pattern="[0-9]{15}"')+scan('imei')+'<button type="button" class="secondary" data-device-photo>Lire boîte / écran (gratuit)</button>'+field('imei2','IMEI 2 (facultatif)','text',S.catalogChoice?.attributes?.imei2||'',false,'inputmode="numeric" maxlength="15" pattern="[0-9]{15}"')+scan('imei2')+field('serial','Numéro de série','text',S.catalogChoice?.scanIdentity?.kind==='serial'?S.catalogChoice.scanIdentity.code:S.catalogChoice?.attributes?.serial||'',false)+field('quantity','Quantité','number','1',true,'min="0.001" step="0.001"')+selectMarkup('purchase_currency','Devise',curOpts,purchaseCurrency125(purchaseDefault125())||'CAD')+coin('purchase','Achat','')+(S.p?selectMarkup('lot_id','Lot',options(lots,'reference'),S.lot):autoCash131(ws,{country:true}))+field('commercial_country','Pays de destination (DZ / CA)','text',S.p?'':purchaseDefault125(),false,'maxlength="2" pattern="[A-Za-z]{2}"')+field('color','Couleur','text',S.catalogChoice?.attributes?.color||'',false)+field('storage','Stockage','text',S.catalogChoice?.attributes?.storage||'',false)+characteristicFields(S.catalogChoice?.attributes),async(d,k)=>{
  if(key!==cartScope())throw Error(t('Actualise la fiche.'));
  if(!purchaseEnabled125(d.purchase_country))throw Error(t('Active le pays de stockage avant l’achat.'));
  if(d.tracking==='serial'&&(!d.imei&&!d.serial.trim()||Number(d.quantity)!==1))throw Error(t('IMEI ou série'));
  if(d.imei2&&(!d.imei||d.imei2===d.imei))throw Error(t('Deux IMEI différents sont requis.'));
  if(!S.p&&ws.find(x=>x.id===d.wallet_id)?.currency!==d.purchase_currency)throw Error(t('Vérifie la caisse et la devise.'));
  const result=await mutations('inventory.add',{...context(),...d,purchase_cost_minor:amount(d.purchase),transport_cost_minor:amount(d.transport||'0'),quantity:Number(d.quantity),attributes:clean({color:d.color,storage:d.storage,commercial_country:d.commercial_country||d.purchase_country,imei2:d.imei2,...checkedCharacteristics(d)})},k);
  if(result?.id&&key===cartScope()&&S.page==='Achats'){S.catalogChoice=null;stockLookup(result.id,result.id);}
  return result;
 });
}
Object.assign(AR,{'Scanner intelligent':'ماسح ذكي','Scanner une photo':'مسح صورة','Choisir un identifiant':'اختر معرفاً','Code non reconnu. Essaie un IMEI ou un numéro de série.':'رمز غير معروف. جرّب IMEI أو الرقم التسلسلي.','IMEI à vérifier':'IMEI يحتاج إلى تحقق','Recherche dans cet espace…':'البحث في هذه المساحة…','Aucun téléphone trouvé dans cet espace.':'لم يتم العثور على هاتف في هذه المساحة.','Chercher dans mes autres espaces':'البحث في مساحاتي الأخرى','Préparer un achat':'تحضير عملية شراء','Aucun résultat dans les espaces consultés.':'لا توجد نتائج في المساحات التي تم البحث فيها.','Certains espaces n’ont pas pu être vérifiés.':'تعذر التحقق من بعض المساحات.','Recherche incomplète. Réessaie.':'البحث غير مكتمل. أعد المحاولة.','Décodage de la photo…':'جار تحليل الصورة…','Aucun identifiant lisible sur la photo.':'لا يوجد معرف مقروء في الصورة.','Approche le code, évite les reflets.':'قرّب الرمز وتجنب الانعكاسات.'});
async function scanCode({imeiOnly=false,each=null,details=false}={}){
 if(document.querySelector('.scanner-dialog[open]'))return null;
 const dialog=document.createElement('dialog');dialog.className='scanner-dialog';dialog.setAttribute('aria-labelledby','scanner-title');
 dialog.innerHTML='<div class="scanner-head"><h2 id="scanner-title">'+esc(t('Scanner intelligent'))+'</h2><button type="button" class="secondary scanner-close" aria-label="'+esc(t('Fermer'))+'">×</button></div><div class="scanner-camera"><video autoplay playsinline muted></video><div class="scanner-frame" aria-hidden="true"></div><p class="scanner-status" role="status">'+esc(t('Caméra en cours de démarrage…'))+'</p></div><div class="scanner-options" style="display:grid;gap:8px;margin-top:12px"></div><label style="display:block;margin-top:12px">'+esc(t('Scanner une photo'))+'<input type="file" accept="image/*" style="max-width:100%"></label><form class="scanner-manual"><label>'+esc(t('IMEI ou série'))+'<input name="code" autocomplete="off" autocapitalize="off" spellcheck="false" required></label><button type="submit">'+esc(t('Rechercher'))+'</button></form>';
 document.body.append(dialog);const video=dialog.querySelector('video'),statusEl=dialog.querySelector('.scanner-status'),opts=dialog.querySelector('.scanner-options'),file=dialog.querySelector('input[type=file]');let stream=null,ended=false,timer,paused=false,iteration=0;
 try{return await new Promise(resolve=>{
  const stop=()=>{clearTimeout(timer);stream?.getTracks().forEach(track=>track.stop());};
  let previous='',locked=false;const finish=candidate=>{const value=candidate?.code||null;if(ended)return;if(value&&each){if(locked||value===previous)return;previous=value;locked=true;paused=true;opts.replaceChildren();const feedback=(ok,text)=>{statusEl.textContent=text;statusEl.style.color=ok?'#a7f3d0':'#fecaca';try{const ac=new AudioContext(),o=ac.createOscillator(),g=ac.createGain();o.frequency.value=ok?850:230;g.gain.value=.06;o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+.13);o.onended=()=>ac.close();}catch{}};Promise.resolve().then(()=>each(value,candidate?.details||{})).then(m=>feedback(true,m||'✓'),e=>feedback(false,e.message)).finally(()=>{locked=false;paused=false;dialog.querySelector('form').reset();});return;}ended=true;stop();resolve(details?candidate:value);};
  const accept=(values,manual=false)=>{
   if(ended)return false;if(!values.length||manual)previous='';values=values.filter(x=>!imeiOnly||x.kind==='imei');
   if(!values.length){if(manual)statusEl.textContent=t('Code non reconnu. Essaie un IMEI ou un numéro de série.');return false;}
   if(values.length===1&&values[0].valid!==false){finish(values[0]);return true;}
   paused=true;opts.replaceChildren();const title=document.createElement('strong');title.textContent=t('Choisir un identifiant');opts.append(title);
   for(const x of values){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=x.code+(x.valid===false?' · '+t('IMEI à vérifier'):'');b.onclick=()=>finish(x);opts.append(b);}
   const retry=document.createElement('button');retry.type='button';retry.className='secondary';retry.textContent=t('Scanner');retry.onclick=()=>{opts.replaceChildren();paused=false;};opts.append(retry);return true;
  };
  dialog.querySelector('.scanner-close').onclick=()=>finish(null);
  dialog.querySelector('form').onsubmit=e=>{e.preventDefault();accept(scanWithDetails(new FormData(e.target).get('code')),true);};
  dialog.oncancel=e=>{e.preventDefault();finish(null);};dialog.showModal();
  const unavailable=()=>{if(!ended){stop();dialog.classList.add('camera-unavailable');statusEl.textContent=t('Caméra indisponible. Utilise la saisie manuelle.');}};
  const canvas=document.createElement('canvas');const detectorPromise=nativeDetector();loadZXing().catch(()=>{});
  file.onchange=async()=>{const f=file.files[0];if(!f)return;paused=true;opts.replaceChildren();statusEl.textContent=t('Décodage de la photo…');let url;try{
   url=URL.createObjectURL(f);const img=new Image();img.src=url;await img.decode();const detector=await detectorPromise;
   for(let i=0;i<3&&!ended;i++){const values=await decodeFrame(img,document.createElement('canvas'),detector,i);if(accept(values))return;}
   if(!ended)statusEl.textContent=t('Aucun identifiant lisible sur la photo.');
  }catch{if(!ended)statusEl.textContent=t('Aucun identifiant lisible sur la photo.');}finally{if(url)URL.revokeObjectURL(url);file.value='';if(!opts.childElementCount)paused=false;}};
  (async()=>{try{
   if(!navigator.mediaDevices?.getUserMedia){unavailable();return;}
   const acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},audio:false});
   if(ended){acquired.getTracks().forEach(t=>t.stop());return;}stream=acquired;video.srcObject=stream;await video.play();if(ended)return;
   const detector=await detectorPromise;statusEl.textContent=t('Approche le code, évite les reflets.');
   const scan=async()=>{if(ended)return;try{if(!paused&&video.readyState>=2&&video.videoWidth){const values=await decodeFrame(video,canvas,detector,iteration++);if(!paused&&!ended)accept(values);}}catch{}if(!ended)timer=setTimeout(scan,paused?300:220);};scan();
  }catch{unavailable();}})();
 });}finally{stream?.getTracks().forEach(t=>t.stop());dialog.remove();}
}
async function smartScan(){
 if(workspaceActive())return workspaceSmartScan();
 const origin=cartScope(),scan=await scanCode({details:true}),code=scan?.code;if(!code||origin!==cartScope()||!S.session)return;if(await detect97(code))return;
 const dialog=document.createElement('dialog');dialog.className='scanner-dialog';
 dialog.innerHTML='<div class="scanner-head"><h2>'+esc(t('Scanner intelligent'))+'</h2><button type="button" class="secondary scanner-close" aria-label="'+esc(t('Fermer'))+'">×</button></div><p dir="ltr"><strong>'+esc(code)+'</strong></p><p data-scan-status role="status">'+esc(t('Recherche dans cet espace…'))+'</p><div data-scan-results style="display:grid;gap:8px"></div>';
 document.body.append(dialog);dialog.querySelector('.scanner-close').onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();
 const statusEl=dialog.querySelector('[data-scan-status]'),results=dialog.querySelector('[data-scan-results]'),valid=()=>dialog.open&&S.session&&cartScope()===origin;
 const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.onclick=async()=>{try{await fn();}catch(e){if(valid())statusEl.textContent=e.message;}};results.append(b);return b;};
 const search=async ctx=>{const r=await read('stock.inventory',{...ctx,search:code,status:'',location:'',category:'',stock_store:null,group:null,after:null});if(!Array.isArray(r.rows))throw Error(t('Recherche incomplète. Réessaie.'));return r.rows.filter(i=>identityMatches(i,code));};
 const initial=context();
 const open=async(i,ctx)=>{if(!valid())return;dialog.close();S.e=ctx.enterprise_id;S.p=ctx.partnership_id||'';S.s=ctx.store_id||'';S.noStore=!S.s;S.lot='';closeMenu();stockLookup(code,i.id);await render();if(!$('device-window'))$('device-close')?.closest('section')?.scrollIntoView({block:'start'});};
 const show=(found,ctx,label)=>{for(const i of found)button([i.name,t(statusMap[i.status]||i.status),label].filter(Boolean).join(' · '),()=>open(i,ctx));};
 const purchase=()=>{if(!owner()||!initial.enterprise_id||!scanCandidates(code).some(x=>x.kind!=='id'))return;button(t('Préparer un achat'),()=>{if(!valid())return;S.catalogChoice={tracking:'serial',scanIdentity:scan,name:scan.details?.name,attributes:scan.details};dialog.close();tabState.set('Achats','Achat unitaire');goPage('Achats');});};
 const other=()=>button(t('Chercher dans mes autres espaces'),async()=>{
  if(!valid())return;results.replaceChildren();statusEl.textContent=t('Recherche dans cet espace…');
  const scopes=[];for(const e of S.home.enterprises){if(e.role!=='owner')continue;for(const p of [null,...S.home.partnerships.filter(p=>actingIds(p).includes(e.id))]){if(e.id===initial.enterprise_id&&(p?.id||null)===initial.partnership_id)continue;scopes.push({ctx:{enterprise_id:e.id,partnership_id:p?.id||null,store_id:null},label:enterpriseLabel(e)+(p?' · '+partnerLabel(p):'')});}}
  let count=0,failed=false;for(const {ctx,label} of scopes){if(!valid())return;try{const found=await search(ctx);if(!valid())return;count+=found.length;show(found,ctx,label);}catch{failed=true;}}
  if(valid()){statusEl.textContent=(count?String(count)+' '+t('Téléphones'):t('Aucun résultat dans les espaces consultés.'))+(failed?' '+t('Certains espaces n’ont pas pu être vérifiés.'):'');if(!count&&!failed)purchase();}
 });
 try{const found=await search(initial);if(!valid())return;statusEl.textContent=found.length?String(found.length)+' '+t('Téléphones'):t('Aucun téléphone trouvé dans cet espace.');if(found.length===1){await open(found[0],initial);}else if(found.length)show(found,initial,'');else{other();purchase();}}
 catch{if(valid()){statusEl.textContent=t('Recherche incomplète. Réessaie.');other();}}
}

function previewLabel(item){
 const code=String(item.imei||'');if(!/^\d{15}$/.test(code))throw Error('IMEI à 15 chiffres requis');
 const ar=S.lang==='ar',dialog=document.createElement('dialog');dialog.className='label-preview';
 dialog.innerHTML='<header><strong>'+esc(ar?'رمز QR والباركود':'QR et code-barres')+'</strong><button type="button" class="secondary" data-close aria-label="'+esc(ar?'إغلاق':'Fermer')+'">×</button></header><h3>'+esc(item.name)+'</h3><div class="label-codes"><img alt="QR"><canvas></canvas><bdi>'+esc(code)+'</bdi></div><div class="label-actions"><button type="button" data-print>'+esc(ar?'طباعة':'Imprimer')+'</button><button type="button" class="secondary" data-share>'+esc(ar?'مشاركة':'Partager')+'</button></div>';
 const qr=qrcode(0,'M');qr.addData(code,'Numeric');qr.make();const img=dialog.querySelector('img');img.src=qr.createDataURL(8,32);
 const barcode=dialog.querySelector('canvas');globalThis.JsBarcode(barcode,code,{format:'CODE128',height:65,width:2,margin:12,displayValue:false});
 dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.querySelector('[data-print]').onclick=()=>printLabel(item);
 dialog.querySelector('[data-share]').onclick=async()=>{try{await img.decode();const c=document.createElement('canvas');c.width=640;c.height=560;const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,180,20,280,280);const bw=Math.min(580,barcode.width);ctx.drawImage(barcode,(640-bw)/2,320,bw,100);ctx.fillStyle='#111';ctx.textAlign='center';ctx.font='20px sans-serif';ctx.fillText(code,320,460);ctx.font='18px sans-serif';ctx.fillText(item.name,320,500,600);const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));if(!blob)throw Error('Image indisponible');const file=new File([blob],'IMEI-'+code+'.png',{type:'image/png'});if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file]});}else{const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=file.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}}catch(e){if(e.name!=='AbortError')notify(e.message,true);}};
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
}
function labelPdf(canvas) {
  const {width, height} = canvas;
  const pixels = canvas.getContext('2d').getImageData(0,0,width,height).data;
  let hex = '';
  for (let pixel=0; pixel<width*height; pixel+=8) {
    let byte=0;
    for (let bit=0; bit<8; bit++) byte = byte*2 + Number(pixels[(pixel+bit)*4] >= 128);
    hex += byte.toString(16).padStart(2,'0');
  }
  const w=(50*72/25.4).toFixed(5), h=(25*72/25.4).toFixed(5);
  const draw='q '+w+' 0 0 '+h+' 0 0 cm /Label Do Q';
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Label 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /ASCIIHexDecode /Length '+(hex.length+1)+' >>\nstream\n'+hex+'>\nendstream',
    '<< /Length '+draw.length+' >>\nstream\n'+draw+'\nendstream'
  ];
  let pdf='%PDF-1.4\n';
  const offsets=[];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf+=offsets.length+' 0 obj\n'+obj+'\nendobj\n';
  }
  const xref=pdf.length;
  pdf+='xref\n0 6\n0000000000 65535 f \n';
  for(const offset of offsets) pdf+=String(offset).padStart(10,'0')+' 00000 n \n';
  pdf+='trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
  return new Blob([pdf],{type:'application/pdf'});
}


function printLabel(item){
 const code=String(item.imei||'');if(!/^\d{15}$/.test(code))throw Error('IMEI à 15 chiffres requis');
 const ar=S.lang==='ar',dialog=document.createElement('dialog');dialog.className='label-preview';
 dialog.innerHTML='<header><strong>'+esc(ar?'طباعة الملصق':'Étiquette 50 × 25 mm')+'</strong><button type="button" class="secondary" data-close>×</button></header><label>'+esc(ar?'النوع':'Format')+'<select><option value="barcode">Code-barres</option><option value="qr">QR code</option></select></label><div class="label-codes"><canvas width="800" height="400"></canvas></div><div class="label-actions"><button type="button" data-print>'+esc(ar?'طباعة أو مشاركة PDF':'Imprimer / partager PDF')+'</button><button type="button" class="secondary" data-download>PDF</button></div><p class="muted">'+esc(ar?'اطبع بالحجم الحقيقي 100٪':'Imprimer à taille réelle (100 %). Sur iPhone, choisir Imprimer dans le menu de partage.')+'</p>';
 const canvas=dialog.querySelector('canvas'),select=dialog.querySelector('select');let file;
 function refresh(){const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,800,400);ctx.fillStyle='#000';if(select.value==='barcode'){const target={};globalThis.JsBarcode(target,code,{format:'CODE128',displayValue:false});const bars=target.encodings.map(p=>p.data).join(''),unit=Math.floor(800/(bars.length+20)),left=Math.floor((800-bars.length*unit)/2);for(let i=0;i<bars.length;i++)if(bars[i]==='1')ctx.fillRect(left+i*unit,74,unit,208);}else{const qr=qrcode(0,'M');qr.addData(code,'Numeric');qr.make();const n=qr.getModuleCount(),unit=10,left=Math.floor((800-n*unit)/2);for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect(left+x*unit,62+y*unit,unit,unit);}ctx.textAlign='center';ctx.font='32px monospace';ctx.fillText('IMEI '+code,400,337);ctx.font='bold 28px sans-serif';ctx.fillText(item.name,400,378,730);file=new File([labelPdf(canvas)],'IMEI-'+code+'.pdf',{type:'application/pdf'});}
 function download(){const url=URL.createObjectURL(file),link=document.createElement('a');link.href=url;link.download=file.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
 select.onchange=refresh;dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.querySelector('[data-download]').onclick=download;dialog.querySelector('[data-print]').onclick=async()=>{try{if(navigator.canShare?.({files:[file]}))await navigator.share({files:[file]});else download();}catch(e){if(e.name!=='AbortError')notify(e.message,true);}};refresh();dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
}

Object.assign(AR,{
 'Prix proposé':'السعر المقترح','Fixer le prix':'تحديد السعر','Modifier le prix':'تعديل السعر',
 'Enregistrer le prix':'حفظ السعر','Non défini':'غير محدد','Détails du téléphone':'تفاصيل الهاتف',
 'Vendre au comptant':'بيع نقدًا','Vendre par tranches':'بيع بالتقسيط','Réserver':'حجز',
 'Enregistrer un versement':'تسجيل دفعة','Reste à payer':'المبلغ المتبقي','Versements':'الدفعات',
 'Créer un client':'إنشاء زبون','Choisis le magasin de ce téléphone.':'اختر متجر هذا الهاتف.',
 'Vente indisponible dans cet espace.':'البيع غير متاح هنا.','Aucune caisse compatible.':'لا يوجد صندوق مناسب.',
 'Actualise la fiche.':'حدّث بيانات الهاتف.','Espèces DZD':'نقدًا بالدينار الجزائري','Montant incorrect.':'المبلغ غير صحيح.',
 'Ouvrir une fiche du stock commun pour vendre ou encaisser.':'افتح بطاقة من المخزون المشترك للبيع أو تسجيل دفعة.',
 'Annuler ne rembourse pas automatiquement l’acompte.':'الإلغاء لا يرد العربون تلقائيا.',
 'Prix après déduction de l’acompte à encaisser intégralement.':'يُدفع كامل الباقي بعد خصم العربون.',
 'Confirmer la réservation':'تأكيد الحجز','Confirmer la vente':'تأكيد البيع','Confirmer le versement':'تأكيد الدفعة'
});
async function deviceCommerce(i){
 if(i?.sale_allowed===false&&i.status!=='transit')return '<p class="muted">'+esc(t('Consultation uniquement'))+'</p>';
 if(i?.commerce_scope&&!S.home?.enterprises?.some(e=>e.id===i.commerce_scope.enterprise_id))return '<p class="muted">'+esc(t('Consultation uniquement'))+'</p>';
 if(i?.status==='transit'&&S.p){
  const ctx=context(),scope=cartScope(),choices=stores.slice();
  if(!choices.length)return '<p class="muted">Aucun magasin accessible dans cet espace. Ouvre le lot dans l’entreprise destinataire.</p>';
  return form('Confirmer la réception',selectMarkup('receiving_store','Magasin de réception',options(choices),choices.length===1?choices[0].id:'')+'<p class="full">Confirme uniquement si le téléphone est physiquement arrivé au magasin choisi.</p>',async(d,k)=>{
   if(cartScope()!==scope||S.device!==i.id||!choices.some(x=>x.id===d.receiving_store))throw Error('Actualise la fiche et choisis un magasin valide.');
   const target={...ctx,store_id:d.receiving_store};
   const lots=await read('receive.lots',target);const candidates=Array.isArray(lots)?lots:lots.items||[];
   for(const lot of candidates){if(i.lot_id&&lot.id!==i.lot_id)continue;const result=await read('receive.items',{...target,lot_id:lot.id});const items=Array.isArray(result)?result:result.items||[];if(items.some(x=>x.id===i.id))return mutations('lot.receive',{...target,lot_id:lot.id,ids:[i.id]},k);}
   throw Error('Ce téléphone ne figure pas dans les lots réceptionnables du magasin choisi. Vérifie la destination et les permissions depuis le lot.');
  });
 }
 if(i?.tracking!=='serial'||!['available','reserved','sold'].includes(i.status))return '';
 if(!S.p&&owner()&&!i.store_id&&i.physical_country)return personalCommerce125(i);
 const msg=x=>'<p class="muted">'+esc(t(x))+'</p>';
 const shared=S.p?i.commerce_scope:null;
 const store=shared?{id:shared.store_id,name:shared.name,country:shared.country}:stores.find(x=>x.id===S.s),
 scope=cartScope(),ctx=shared?{enterprise_id:shared.enterprise_id,store_id:shared.store_id,partnership_id:S.p}:context();
 if(!store||(!shared&&i.store_id&&i.store_id!==S.s)){
  const target=stores.find(x=>x.id===i.store_id);
  return msg('Choisis le magasin de ce téléphone.')+(target?btn(target.name,()=>{S.s=target.id;S.catalogChoice=null;}):'');
 }
 if(!navigator.onLine)return msg('Vente indisponible dans cet espace.');
 let data,customers=[];
 try{
  [data,customers]=await Promise.all([read('device.commerce',{...ctx,inventory_id:i.id}),i.status==='available'?read('client.search',ctx):Promise.resolve([])]);
  if(data.status!==i.status)return msg('Actualise la fiche.');
 }catch{return msg('Vente indisponible dans cet espace.');}
 const check=()=>{if(cartScope()!==scope||S.device!==i.id)throw Error(t('Actualise la fiche.'));};
 const invalid=()=>{throw Error(t('Montant incorrect.'));};
 const panel=(title,body,icon='Ventes')=>'<details class="device-action" name="device-actions"><summary>'+uiIcon(icon)+'<span>'+esc(t(title))+'</span></summary>'+body+'</details>';
 const r=data.reservation,s=data.sale;
 if(i.status==='sold'){
  if(!s)return msg('Vente indisponible dans cet espace.');
  const paid=s.payments.reduce((v,p)=>v+BigInt(p.minor),0n),due=BigInt(s.total_minor)-paid-BigInt(s.written_off_minor);
  const money=v=>esc(fmt(v,s.currency));
  return '<h3>'+esc(s.customer)+' · '+esc(date(s.created_at))+'</h3>'+
   '<dl class="device-totals">'+[['Prix de vente',s.total_minor],['Encaissé',paid],['Reste à payer',due]].map(([label,n])=>'<div><dt>'+esc(t(label))+'</dt><dd>'+money(n)+'</dd></div>').join('')+'</dl>'+
   (BigInt(s.written_off_minor)?msg('Créance irrécouvrable')+money(s.written_off_minor):'')+
   (due>0n&&s.due_date?msg('Échéance')+esc(s.due_date):'')+
   panel('Versements',table(['Date','Montant'],s.payments.map(p=>[esc(date(p.at)),money(p.minor)])))+
   (due>0n&&!BigInt(s.written_off_minor)?panel('Enregistrer un versement',form('Confirmer le versement',coin('amount','Montant',''),(d,k)=>{
    check();const v=amount(d.amount);if(BigInt(v)<=0n||BigInt(v)>due)invalid();
    return mutations('payment.add',{...ctx,sale_id:s.id,amount_minor:v},k);
   })):'')+saleActions(i,s,paid,check,panel,ctx);
 }
 if(i.status==='reserved'&&!r)return msg('Actualise la fiche.');
 const wallets=data.wallets.filter(w=>w.currency===purchaseCurrency125(store.country)&&(!r?.wallet_id||r.wallet_id===w.id));
 const wallet=()=>fixedCash131('wallet_id',wallets,purchaseCurrency125(store.country),ctx.enterprise_id);
 const client=required=>clientSelector(customers,required,ctx);
 const deposit=BigInt(r?.deposit_minor||0);
 const currency=({DZ:'DZD',CA:'CAD'})[store.country],price=data.price?.currency===currency?data.price:null;
 const suggested=price?(BigInt(price.amount_minor)/100n)+'.'+price.amount_minor.padStart(2,'0').slice(-2):'';
 const priceBox=()=>'<div class="device-price">'+
  ((i.price_allowed===true||(i.price_allowed==null&&(shared?shared.price_allowed===true&&S.home?.enterprises?.some(e=>e.id===shared.enterprise_id&&e.role==='owner'):owner())))&&currency?panel(price?'Modifier le prix':'Fixer le prix',form('Enregistrer le prix',
   coin('suggested',t('Prix proposé')+' ('+currency+')',suggested),(d,k)=>{
    check();const value=amount(d.suggested);
    if(BigInt(value)<=0n||BigInt(value)>99999999999999n)invalid();
    return mutations('device.price.set',{...ctx,inventory_id:i.id,currency,amount_minor:value,revision:price?.revision},k);
   }),'Caisses'):'')+'</div>';
 let html=r?'<p>'+esc(r.customer)+' · '+esc(date(r.expires_at))+' · '+esc(t('Acompte'))+' '+esc(fmt(deposit,r.currency||''))+'</p>':'';
 const sell=credit=>panel(credit?'Vendre par tranches':'Vendre au comptant',form('Confirmer la vente',
  (r?'':client(credit))+wallet()+coin('amount','Prix de vente',suggested)+
  (credit?coin('paid','Nouvel encaissement (hors acompte)')+field('due_date','Échéance','date'):deposit?msg('Prix après déduction de l’acompte à encaisser intégralement.'):'')+
  field('warranty','Garantie','text','',false)+'<output class="full" data-deposit="'+deposit+'" aria-live="polite"></output>',(d,k)=>{
   check();if(r&&Date.parse(r.expires_at)<=Date.now())throw Error(t('Actualise la fiche.'));
   if(price&&amount(d.amount)===price.amount_minor&&wallets.find(w=>w.id===d.wallet_id)?.currency!==currency)throw Error(t('Caisse'));
   const total=BigInt(amount(d.amount)),paid=credit?BigInt(amount(d.paid)):total-deposit;
   if(total<=0n||paid<0n||paid+deposit>total||(credit&&paid+deposit===total))invalid();
   return mutations('sale.create',{...ctx,inventory_id:i.id,quantity:1,customer_id:r?.customer_id||d.customer_id,wallet_id:d.wallet_id,
    amount_minor:String(total),paid_minor:String(paid),due_date:d.due_date,warranty:d.warranty},k);
  }));
 html+=wallets.length?sell(false)+sell(true):msg('Aucune caisse compatible.');
 const priceHeader=priceBox()+(r?clientButton('Compléter la fiche',ctx):'');
 if(r)return priceHeader+html+panel('Annuler réservation',(deposit?msg('Annuler ne rembourse pas automatiquement l’acompte.'):'')+
  form('Annuler réservation','',(_,k)=>{check();return mutations('reservation.cancel',{...ctx,id:i.id},k);}));
 return priceHeader+html+panel('Réserver',form('Confirmer la réservation',client(true)+field('expires','Date expiration','datetime-local')+coin('deposit','Acompte ('+currency+')','0')+(wallets.length?wallet(false):msg('Aucune caisse compatible pour un acompte. Réservation sans acompte possible.'))+'<div class="full reservation130-summary">'+esc(t('Prix de vente'))+' : '+esc(price?fmt(price.amount_minor,currency):t('Non enregistré'))+'</div>',(d,k)=>{
  check();const v=amount(d.deposit||'0');
  if(!Number.isFinite(Date.parse(d.expires))||Date.parse(d.expires)<=Date.now())throw Error(t('Date expiration'));
  if(price&&BigInt(v)>BigInt(price.amount_minor))throw Error('L’acompte dépasse le prix de vente.');
  if(BigInt(v)&&!wallets.some(w=>w.id===d.wallet_id))throw Error('Une caisse compatible est obligatoire pour encaisser un acompte. Actualise la page ou réserve sans acompte.');
  return mutations('reservation.create',{...ctx,id:i.id,customer_id:d.customer_id,expires_at:new Date(d.expires).toISOString(),deposit_minor:v,wallet_id:BigInt(v)?d.wallet_id:null},k);
 }));
}
function bindSalePreview(out){
 const f=out.closest('form'),deposit=BigInt(out.dataset.deposit);
 const update=()=>{
  out.textContent='';
  if(!f.elements.amount.value)return;
  try{
   const total=BigInt(amount(f.elements.amount.value));
   const credit=!!f.elements.paid,paid=credit?BigInt(amount(f.elements.paid.value)):total-deposit;
   const due=total-deposit-paid;
   if(paid<0n||due<0n||total<=0n||(credit&&!due))throw Error();
   const cur=f.elements.wallet_id.dataset.cashCurrency||'';
   out.textContent=t('Nouvel encaissement (hors acompte)')+' '+fmt(paid,cur)+' · '+t('Reste à payer')+' '+fmt(due,cur);
  }catch{out.textContent=t('Montant incorrect.');}
 };
 f.addEventListener('input',update);update();
}
function deviceInfo(i){
 const editable=owner()&&((S.s&&i.store_id===S.s)||(!S.s&&!S.p&&!i.store_id&&i.price_allowed===true))&&i.tracking==='serial'&&['available','reserved'].includes(i.status);
 if(!editable)return '';
 const ctx=context(),key=cartScope(),previous={name:i.name,color:String(i.attributes?.color??''),storage:String(i.attributes?.storage??'')};const oldSpecs=Object.fromEntries(characteristicKeys.map(k=>[k,String(i.attributes?.[k]??'')]));
 return '<details class="device-action" name="device-actions"><summary>'+uiIcon('Réglages')+'<span>'+esc(t('Modifier la fiche'))+'</span></summary>'+
  form('Enregistrer',field('name','Produit','text',previous.name,true,'maxlength="150"')+field('color','Couleur','text',previous.color,false,'maxlength="60"')+field('storage','Stockage','text',previous.storage,false,'maxlength="60"')+characteristicFields(oldSpecs)+'<button type="button" class="secondary" data-rescan-device>Scanner les caractéristiques</button>'+note('reason','Motif',true),(d,k)=>{
   if(key!==cartScope()||S.device!==i.id)throw Error(t('Actualise la fiche.'));
   return mutations('device.specs',{...ctx,inventory_id:i.id,previous,name:d.name.trim(),color:d.color.trim(),storage:d.storage.trim(),previous_characteristics:oldSpecs,characteristics:Object.fromEntries(characteristicKeys.map(x=>[x,checkedCharacteristics(d)[x]||''])),reason:d.reason.trim()},k);
  })+'</details>';
}
Object.assign(AR,{"Valeur du stock au coût":"قيمة المخزون بسعر التكلفة","Taux moyen pondéré":"متوسط سعر الصرف المرجح","Coût d’achat net, transport et frais · Stock filtré":"صافي تكلفة الشراء والنقل والمصاريف · المخزون المحدد","Aucun stock à valoriser dans cette sélection.":"لا يوجد مخزون للتقييم في هذا الاختيار.","Conversion incomplète : taux validé ou devise compatible manquant.":"التحويل غير مكتمل: سعر صرف معتمد أو عملة متوافقة غير متوفرة.","Compteurs selon les filtres de recherche et de localisation":"العدادات حسب البحث والموقع","Tous les magasins":"جميع المتاجر","Localisation":"الموقع","Par modèle":"حسب الطراز","Par IMEI":"حسب IMEI","Changer la vue":"تغيير العرض","Tous les modèles":"جميع الطرازات","Voir le groupe complet":"عرض المجموعة كاملة","Valeur au coût":"القيمة بالتكلفة","Coût moyen unitaire":"متوسط تكلفة الوحدة","Prix de revient DZD":"التكلفة بالدينار","Prix de revient CAD":"التكلفة بالدولار الكندي","Marge prévisionnelle":"الهامش المتوقع","Articles correspondant aux filtres":"القطع المطابقة للمرشحات","Fiches affichées":"البطاقات المعروضة","Sélectionner la page":"تحديد الصفحة","sélectionnés":"محدد","Imprimer les étiquettes":"طباعة الملصقات","Ajouter au panier de vente":"إضافة إلى سلة البيع","Frais supplémentaires":"المصاريف الإضافية","Taux manquant":"سعر الصرف غير متوفر"});
const stockStatus=()=>S.stockFilter==='all'?'':S.stockFilter||'available';
const stockNum=v=>Number(v||0).toLocaleString(S.lang==='ar'?'ar-DZ':'fr-CA',{maximumFractionDigits:3});
const stockRate=v=>v==null?t('Taux manquant'):Number(v).toLocaleString(S.lang==='ar'?'ar-DZ':'fr-CA',{maximumFractionDigits:6})+' DZD/CAD';
const stockResetPage=()=>{S.device='';S.stockGroupKey=null;S.pages.delete(pageKey('inventory'));};
function stockOverview(d){
 const v=d.valuation,counts=d.counts||{};
 const hero=d.financial&&v?'<div class="stock-value"><small>'+esc(t('Valeur du stock au coût'))+'</small><strong>'+esc(v.stock_count?fmt(v.cost_dzd,'DZD'):'—')+'</strong><span>'+esc(v.stock_count?fmt(v.cost_cad,'CAD'):'—')+'</span><div class="stock-value-rate"><span>'+esc(t('Taux moyen pondéré'))+'</span><b>'+esc(stockRate(d.rate))+'</b></div><small>'+esc(t('Coût d’achat net, transport et frais · Stock filtré'))+'</small>'+(!v.stock_count?'<small>'+esc(t('Aucun stock à valoriser dans cette sélection.'))+'</small>':(v.missing_dzd||v.missing_cad)?'<small class="stock-value-warning">'+esc(t('Conversion incomplète : taux validé ou devise compatible manquant.'))+'</small>':'')+(v.native?.length?'<div class="stock-native">'+v.native.map(x=>'<span>'+esc(fmt(x.amount_minor,x.currency))+'</span>').join('')+'</div>':'')+'</div>':'';
 const stats=[['available','Disponible'],['transit','En transit'],['reserved','Réservé'],['sold','Vendu']];
 return '<div class="module-overview stock-overview">'+hero+'<div class="stock-stat-grid">'+stats.map(([key,label])=>'<button type="button" class="stock-stat '+(stockStatus()===key?'stock-active':'')+'" data-stock-status="'+key+'" aria-pressed="'+(stockStatus()===key)+'"><span>'+esc(t(label))+'</span><strong>'+esc(stockNum(counts[key]))+'</strong></button>').join('')+'</div><p class="hub-note">'+esc(t('Compteurs selon les filtres de recherche et de localisation'))+'</p></div>';
}
function stockPager(d){const hist=S.pages.get(pageKey('inventory'))||[null];return '<div class="actions">'+(hist.length>1?btn('Précédent',()=>{S.device='';S.pages.set(pageKey('inventory'),hist.slice(0,-1));}):'')+(d.has_more?btn('Plus',()=>{S.device='';S.pages.set(pageKey('inventory'),[...hist,d.rows.at(-1).id]);}):'')+'</div>';}
function stockPrintBatch(items){if(!items.length)return;const w=window.open('','_blank');if(!w)throw Error('Autorise les fenêtres pour imprimer.');const doc=w.document,style=doc.createElement('style');style.textContent='@page{size:50mm 45mm;margin:2mm}body{margin:0;text-align:center;font:11px monospace}.label{break-after:page;page-break-after:always}.label:last-child{break-after:auto;page-break-after:auto}img,canvas{display:block;margin:auto}';doc.head.append(style);let waits=[];for(const i of items){const code=i.imei;if(!/^\d{15}$/.test(code||''))continue;const label=doc.createElement('div');label.className='label';const qr=qrcode(0,'M');qr.addData(code,'Numeric');qr.make();const img=doc.createElement('img');img.style.width='20mm';img.style.height='20mm';waits.push(new Promise(resolve=>{img.onload=resolve;img.onerror=resolve;img.src=qr.createDataURL(4,8);}));const txt=doc.createElement('div');txt.textContent=i.name+' · '+deviceIdentity(i);const barcode=doc.createElement('canvas');try{globalThis.JsBarcode(barcode,code,{format:'CODE128',height:48,width:2,margin:8,displayValue:true,fontSize:12});barcode.style.width='45mm';}catch{}label.append(img,barcode,txt);doc.body.append(label);}Promise.all(waits).then(()=>w.print());}
function bindStockInventory(){const root=$('stock-list');if(!root)return;const selected=()=>[...root.querySelectorAll('[data-stock-select]:checked')].map(b=>S.stockPageRows.find(i=>i.id===b.value)).filter(Boolean);const update=()=>{const rows=selected();$('stock-selected').textContent=stockNum(rows.length)+' '+t('sélectionnés');$('stock-print').disabled=!rows.some(i=>/^\d{15}$/.test(i.imei||''));if($('stock-sell'))$('stock-sell').disabled=!rows.length||!rows.every(i=>i.status==='available'&&i.tracking==='serial'&&i.store_id===S.s);};root.querySelectorAll('[data-stock-select]').forEach(b=>b.onchange=update);$('stock-select-all').onchange=e=>{root.querySelectorAll('[data-stock-select]').forEach(b=>b.checked=e.target.checked);update();};$('stock-print').onclick=()=>{try{stockPrintBatch(selected().filter(i=>/^\d{15}$/.test(i.imei||'')));}catch(e){notify(e.message,true);}};if($('stock-sell'))$('stock-sell').onclick=()=>{const rows=selected(),st=saleCartState();if(!rows.length||!rows.every(i=>i.status==='available'&&i.tracking==='serial'&&i.store_id===S.s))return;const add=rows.filter(i=>!st.lines.some(x=>x.id===i.id));if(st.lines.length+add.length>100)return notify(t('Maximum 100 articles.'),true);for(const i of add)st.lines.push({id:i.id,name:i.name,code:deviceIdentity(i),tracking:i.tracking,remaining:i.remaining,quantity:'1',price:''});tabState.set('Ventes','Nouvelle vente');goPage('Ventes');};update();}

Object.assign(AR,{'Achat moyen':'متوسط الشراء','Transport moyen':'متوسط النقل','Coût unitaire':'تكلفة الوحدة','Valeur totale':'القيمة الإجمالية','Photo indicative du modèle':'صورة توضيحية للطراز','Voir le groupe complet':'عرض المجموعة كاملة','Tous les modèles':'كل الطرازات','Sélection sur cette page':'تحديد في هذه الصفحة','Imprimer les étiquettes':'طباعة الملصقات','Prix d’achat et transport en devise d’origine':'سعر الشراء والنقل بالعملة الأصلية'});
function stockModelImage(name){
 const m=String(name||'').toLowerCase().match(/(?:iphone\s*|^)(\d{2})(?:\s*(pro\s*max|pro|plus|mini|e))?\b/);
 const key=m?m[1]+(m[2]?'-'+m[2].replace(/\s+/g,'-'):''):'';
 const known=['13-pro-max','14-pro-max','15','15-pro','16-pro'];
 return '<span class="stock-model-photo" aria-label="'+esc(t('Photo indicative du modèle'))+'">'+(known.includes(key)?'<img src="./assets/stock/'+key+'.jpg" alt="" loading="lazy" decoding="async" width="54" height="54">':uiIcon('Scanner'))+'</span>';
}
function stockNativeAverage(values,quantity){
 if(!values?.length)return '—';
 return values.map(v=>fmt(v.amount_minor,v.currency)+(Number(v.quantity)!==Number(quantity)?' ('+stockNum(v.quantity)+'/'+stockNum(quantity)+')':'')).join(' · ');
}
function stockCompactCosts(g,financial){
 if(!financial)return '';
 const q=Number(g.stock_quantity||0);
 const pair=(cad,dzd)=>[cad==null?null:fmt(cad,'CAD'),dzd==null?null:fmt(dzd,'DZD')].filter(Boolean).join(' · ')||'—';
 const cells=[['Achat moyen',stockNativeAverage(g.purchase_average,g.quantity)],['Transport moyen',stockNativeAverage(g.transport_average,g.quantity)],['Coût unitaire',pair(q>0&&g.cost_cad!=null?Number(g.cost_cad)/q:null,q>0&&g.cost_dzd!=null?Number(g.cost_dzd)/q:null)],['Valeur totale',pair(g.cost_cad,g.cost_dzd)]];
 return '<div class="stock-compact-costs">'+cells.map(([label,value])=>'<div><small>'+esc(t(label))+'</small><strong>'+esc(value)+'</strong></div>').join('')+'</div>';
}
function stockCompactGroup(i,g,rows,financial,renderRow,more){
 const specs=[i.attributes?.storage||i.attributes?.capacity||i.storage,i.attributes?.color||i.color].filter(Boolean).join(' · ');
 const ar=S.lang==='ar',q=Number(g.stock_quantity||0),complete=g.count!=null&&Number(g.count)===rows.length;
 const priced=rows.map(x=>({amount:x.price_minor??x.suggested_minor,currency:x.price_currency??x.suggested_currency})).filter(x=>x.amount!=null&&x.currency);
 let price='—';
 if(!complete)price=ar?'افتح المجموعة':'Voir le groupe';
 else if(priced.length){const currencies=[...new Set(priced.map(x=>x.currency))];price=currencies.map(c=>{const v=priced.filter(x=>x.currency===c).map(x=>Number(x.amount));const lo=Math.min(...v),hi=Math.max(...v);return lo===hi?fmt(lo,c):fmt(lo,c)+' – '+fmt(hi,c);}).join(' / ');if(priced.length<rows.length)price+=' · '+(ar?'جزئي':'Partiel');}
 const cell=(label,value,cls='')=>'<div class="'+cls+'"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong></div>';
 const native=stockNativeAverage(g.purchase_average,g.quantity);
 const unit=q>0?(g.cost_dzd!=null?fmt(Number(g.cost_dzd)/q,'DZD'):g.cost_cad!=null?fmt(Number(g.cost_cad)/q,'CAD'):'—'):'—';
 const total=g.cost_dzd!=null?fmt(g.cost_dzd,'DZD'):g.cost_cad!=null?fmt(g.cost_cad,'CAD'):'—';
 const compact='<div class="stock-group-summary">'+(financial?cell(ar?'متوسط الشراء':'Achat moyen',native)+cell(ar?'التكلفة + النقل':'Coût + transport',unit):'')+cell(ar?'السعر المعروض':'Prix affiché',price,'stock-group-price')+'</div>'+(financial?'<div class="stock-group-total"><small>'+esc(ar?'قيمة المخزون':'Valeur totale du stock')+'</small><strong>'+esc(total)+'</strong></div>':'');
 return '<details class="stock-model stock-compact-model"><summary>'+stockModelImage(i.name)+'<span class="stock-model-title"><strong>'+esc(i.name)+'</strong><small>'+esc(specs)+'</small></span><b>'+esc(stockNum(g.quantity??rows.length))+'</b>'+compact+'</summary>'+(!rows[0]?.enterprise_id?stockCompactCosts(g,financial):'')+rows.map(renderRow).join('')+(more||'')+'</details>';
}
function workspaceStockList(r,f,st){
 const groups=new Map();for(const x of r.rows){const key=JSON.stringify(x.group_key||[x.name,'',x.storage||'',x.color||'']);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(x);}
 const compactRow=(x,inGroup=false)=>{
 const cell=(label,value)=>'<div class="ws-compact-price"><small>'+esc(S.lang==='ar'?label[1]:label[0])+'</small><strong>'+esc(value)+'</strong></div>';
 const empty='—';
 const prices=(x.financial||x.price_minor!=null)?'<div class="ws-compact-prices">'+(x.financial?cell(['Achat CAD','الشراء CAD'],x.purchase_cost_minor!=null&&x.purchase_currency==='CAD'?fmt(x.purchase_cost_minor,'CAD'):empty)+cell(['Taux moyen + transport','متوسط الصرف + النقل'],x.cost_dzd!=null?fmt(x.cost_dzd,'DZD'):empty):'')+cell(['Prix affiché','السعر المعروض'],x.price_minor!=null?fmt(x.price_minor,x.price_currency):empty)+'</div>':'';
 const eye='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
 const cart='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h3l3 13h11l3-9H6"/><circle cx="9" cy="20" r="1"/><circle cx="19" cy="20" r="1"/></svg>';
 const action=(label,key,icon,cls)=>'<button type="button" class="'+cls+'" data-ws-'+key+'="'+esc(x.id)+'" aria-label="'+esc(t(label))+'" title="'+esc(t(label))+'">'+icon+'</button>';
 return '<article class="ws-stock-row ws-stock-compact'+(inGroup?' ws-stock-in-group':'')+'"><label class="stock-check"><input type="checkbox" data-ws-stock-select value="'+esc(x.id)+'" aria-label="'+esc(t('Sélectionner')+' '+x.name)+'"></label>'+(inGroup?'':stockModelImage(x.name))+'<div class="ws-stock-row-info">'+('<strong>'+esc(x.name)+'</strong>')+'<small>'+esc([x.storage,x.color,x.store_name,x.store_country].filter(Boolean).join(' · '))+'</small>'+(x.imei?'<small dir="ltr">'+esc(x.imei)+'</small>':'')+'</div><div class="ws-compact-actions">'+(x.can_open?action('Voir la fiche','open',eye,'secondary'):'')+(x.can_sell&&x.status==='available'&&x.tracking==='serial'&&!st.lines.some(y=>y.id===x.id)?action('Ajouter au panier','add',cart,'ws-stock-cart'):'')+'</div>'+prices+'<div class="ws-compact-footer">'+status(x.status)+(x.financial?'<small>'+esc(wsScopeName(x))+(x.rate!=null?' · '+esc(stockRate(x.rate)):'')+'</small>':'')+'</div></article>';
 };
 const row=x=>f.grouped===false?compactRow(x):'<article class="ws-stock-row'+(f.grouped===false?' ws-stock-row-photo':'')+'"><label class="stock-check"><input type="checkbox" data-ws-stock-select value="'+esc(x.id)+'" aria-label="'+esc(t('Sélectionner')+' '+x.name)+'"></label>'+(f.grouped===false?stockModelImage(x.name):'')+'<div class="ws-stock-row-info"><strong>'+esc(x.name)+'</strong><small>'+esc([x.storage,x.color,x.store_name,x.store_country].filter(Boolean).join(' · '))+'</small>'+(x.financial?'<small>'+esc(wsScopeName(x))+(x.rate!=null?' · '+esc(stockRate(x.rate)):'')+'</small>':'')+(x.imei?'<small dir="ltr">'+esc(x.imei)+'</small>':'')+'<div class="ws-stock-status-line">'+status(x.status)+(x.financial&&x.cost_dzd!=null?'<strong title="'+esc(t('Coût de revient'))+'">'+esc(fmt(x.cost_dzd,'DZD'))+'</strong>':'')+'</div>'+(x.financial?'<small>'+esc([x.purchase_cost_minor!=null?t('Achat')+' '+fmt(x.purchase_cost_minor,x.purchase_currency):null,x.transport_cost_minor!=null&&x.transport_currency?t('Transport')+' '+fmt(x.transport_cost_minor,x.transport_currency):null].filter(Boolean).join(' · '))+'</small>':'')+(x.price_minor!=null?'<small class="ws-stock-sale">'+esc(t('Prix de vente')+' '+fmt(x.price_minor,x.price_currency))+'</small>':'')+'</div><div class="ws-stock-row-actions">'+(x.can_open?wsBtn('Voir la fiche','open',x.id):'')+(x.can_sell&&x.status==='available'&&x.tracking==='serial'&&!st.lines.some(y=>y.id===x.id)?'<button type="button" class="ws-stock-cart" data-ws-add="'+esc(x.id)+'" aria-label="'+esc(t('Ajouter au panier'))+'" title="'+esc(t('Ajouter au panier'))+'">'+uiIcon('Commerce')+'</button>':'')+(!x.can_open&&!x.can_sell?'<small>'+esc(t('Consultation uniquement'))+'</small>':'')+'</div></article>';
 const cards=f.grouped===false?r.rows.map(row).join(''):[...groups].map(([key,rows])=>{const g=(r.groups||[]).find(x=>JSON.stringify(x.group_key)===key)||{};return stockCompactGroup(rows[0],g,rows,g.financial===true,x=>compactRow(x,true),g.count>rows.length&&!f.group?wsBtn('Voir le groupe complet','group-more',key):'');}).join('');
 const tools='<div class="ws-stock-toolbar"><label><input type="checkbox" id="ws-stock-all"> '+esc(t('Sélection sur cette page'))+'</label><span id="ws-stock-selected">0</span>'+wsBtn('Imprimer les étiquettes','stock-print')+wsBtn('Ajouter au panier','stock-add')+'</div>';
 return '<div class="stock-location ws-stock-location">'+[['','Tout'],['CA','Canada'],['transit','En transit'],['DZ','Algérie']].map(([v,k])=>'<button type="button" class="secondary '+((f.location||'')===v?'stock-active':'')+'" data-ws-location="'+v+'" aria-pressed="'+((f.location||'')===v)+'">'+esc(t(k))+'</button>').join('')+'</div><div class="stock-view-switch">'+wsBtn(f.grouped===false?'Par IMEI':'Par modèle','group-toggle')+(f.group?wsBtn('Tous les modèles','group-reset'):'')+'</div>'+tools+'<div class="ws-stock-groups">'+(cards||'<p class="muted">'+esc(t('Aucune donnée'))+'</p>')+'</div>';
}

function inventoryList(items,commerce='',dashboard){
 const filter=stockStatus(),destination=S.stockDestination||'',grouped=S.stockGrouped!==false,visible=items,groups=new Map();
 for(const i of visible){const key=JSON.stringify(i.group_key);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(i);}
 const controls='<div class="stock-filters"><div class="stock-location" role="group" aria-label="'+esc(t('Localisation'))+'">'+[['','Tout'],['CA','Canada'],['transit','En transit'],['DZ','Algérie']].map(([v,k])=>'<button type="button" data-stock-location="'+v+'" aria-pressed="'+(destination===v)+'" class="secondary '+(destination===v?'stock-active':'')+'">'+esc(t(k))+'</button>').join('')+'</div><details class="stock-extra-filters"><summary>Filtres</summary><div class="inventory-controls"><label>'+esc(t('Statut'))+'<select id="stock-filter"><option value="all" '+(!filter?'selected':'')+'>'+esc(t('Tous les statuts'))+'</option>'+['available','reserved','transit','sold','incident','returned'].map(v=>'<option value="'+v+'" '+(v===filter?'selected':'')+'>'+esc(t(statusMap[v]))+'</option>').join('')+'</select></label><label>'+esc(t('Magasin'))+'<select id="stock-store"><option value="">'+esc(t('Tous les magasins'))+'</option>'+(dashboard.stores||[]).map(s=>'<option value="'+esc(s.id)+'" '+(S.stockStore===s.id?'selected':'')+'>'+esc(s.name+' · '+s.country)+'</option>').join('')+'</select></label><label>'+esc(t('Catégorie'))+'<input id="stock-category" value="'+esc(S.stockCategory||'')+'"></label></div></details><div class="stock-view-switch"><button type="button" id="stock-group" class="secondary" aria-pressed="'+grouped+'">'+esc(t(grouped?'Par modèle':'Par IMEI'))+' ▾'+'</button>'+(S.stockGroupKey?btn('Tous les modèles',()=>{stockResetPage();}):'')+'</div></div>';
 const one=i=>{
  const label=i.tracking==='serial'?({available:'Vendre ou réserver',reserved:'Finaliser la vente',sold:'Voir la vente'})[i.status]:'';
  const margin=i.suggested_minor!=null&&i.tracking==='serial'?(i.suggested_currency==='DZD'&&i.cost_dzd!=null?Number(i.suggested_minor)-Number(i.cost_dzd):i.suggested_currency==='CAD'&&i.cost_cad!=null?Number(i.suggested_minor)-Number(i.cost_cad):null):null;
  return '<article class="inventory-card stock-item"><label class="stock-check"><input type="checkbox" data-stock-select value="'+esc(i.id)+'" aria-label="'+esc(t('Sélectionner')+' '+deviceIdentity(i))+'"></label><div class="inventory-icon">'+uiIcon(i.tracking==='serial'?'Scanner':'Stock')+'</div><div class="inventory-info"><strong>'+esc(i.name)+'</strong><small>'+esc([i.attributes?.storage||i.attributes?.capacity,i.attributes?.color,i.store_name].filter(Boolean).join(' · '))+'</small><small class="device-id">'+esc(deviceIdentity(i))+'</small>'+status(i.status)+'</div><div class="inventory-end">'+
  (i.tracking==='quantity'?'<span>'+esc(i.remaining)+'</span>':'')+(i.suggested_minor!=null?'<span class="offer">'+esc(t('Prix proposé'))+' · '+esc(fmt(i.suggested_minor,i.suggested_currency))+'</span>':'')+
  (dashboard.financial&&i.cost_dzd!=null?'<strong>'+esc(t('Coût'))+' · '+esc(fmt(i.cost_dzd,'DZD'))+'</strong>':dashboard.financial&&i.cost_cad!=null?'<strong>'+esc(t('Coût'))+' · '+esc(fmt(i.cost_cad,'CAD'))+'</strong>':'')+
  (dashboard.financial&&margin!=null?'<small>'+esc(t('Marge prévisionnelle'))+' · '+esc(fmt(margin,i.suggested_currency))+'</small>':'')+deviceLink(i.id,'Voir la fiche')+'</div></article>';
 };
 const body=grouped?[...groups.entries()].map(([key,rows])=>{const g=dashboard.groups.find(x=>JSON.stringify(x.group_key)===key)||{};return stockCompactGroup(rows[0],g,rows,dashboard.financial,one,g.count>rows.length&&!S.stockGroupKey?btn('Voir le groupe complet',()=>{stockResetPage();S.stockGroupKey=JSON.parse(key);}):'');}).join(''):visible.map(one).join('');
 const selected=visible.find(i=>i.id===S.device);
 let passport='';
 if(selected){
  const i=selected,store=(S.p&&i.commerce_scope)||stores.find(x=>x.id===(i.store_id||S.s))||{name:i.store_name};
  const specs=[['En stock depuis',i.entered_at?date(i.entered_at):null],['Lot',i.lot_reference],['IMEI 1',i.imei],['IMEI 2',i.imei2],['Numéro de série',i.serial],['Catégorie',i.category],['Stockage',i.attributes?.storage||i.attributes?.capacity||'Non renseigné'],['Couleur',i.attributes?.color||'Non renseigné'],['Pays de stockage',i.store_country||i.physical_country],['Pays de vente',i.commercial_country],['Quantité',i.remaining]];
  specs.push(['Boîte',({sealed:'Scellée',open:'Ouverte',none:'Sans boîte'})[i.attributes?.box]||'Non renseigné'],['Grade',i.attributes?.grade||'Non renseigné'],['Batterie',i.attributes?.battery==null?'Non vérifiée':i.attributes.battery+' %'],['Cycles',i.attributes?.cycles??'Non renseigné'],['État du téléphone',i.attributes?.condition||'Non renseigné'],['Batterie remplacée',({yes:'Oui',no:'Non'})[i.attributes?.replacement]||'Non renseigné']);const baseSpecCount=specs.length;
  if(dashboard.financial&&i.purchase_cost_minor!=null)specs.push(['Achat',fmt(i.purchase_cost_minor,i.purchase_currency)]);
  if(dashboard.financial&&i.transport_currency&&i.transport_cost_minor!=null)specs.push(['Transport',fmt(i.transport_cost_minor,i.transport_currency)]);
  if(dashboard.financial){if(i.cost_dzd!=null)specs.push(['Prix de revient DZD',fmt(i.cost_dzd,'DZD')]);if(i.cost_cad!=null)specs.push(['Prix de revient CAD',fmt(i.cost_cad,'CAD')]);if(dashboard.rate!=null)specs.push(['Taux moyen pondéré',stockRate(dashboard.rate)]);for(const x of i.extra_costs||[])specs.push(['Frais supplémentaires',fmt(x.amount_minor,x.currency)]);const cost=i.suggested_currency==='DZD'?i.cost_dzd:i.suggested_currency==='CAD'?i.cost_cad:null;if(cost!=null&&i.suggested_minor!=null&&i.tracking==='serial')specs.push(['Marge prévisionnelle',fmt(Number(i.suggested_minor)-Number(cost),i.suggested_currency)]);}
  if(dashboard.financial&&i.locked_cost_dzd_minor!=null)specs.push(['Coût',fmt(i.locked_cost_dzd_minor,'DZD')]);
  if(dashboard.financial&&i.locked_profit_dzd_minor!=null)specs.push(['Bénéfice clôturé',fmt(i.locked_profit_dzd_minor,'DZD')]);
  const financialSpecs=specs.splice(baseSpecCount);
  const financeCard=dashboard.financial?'<div class="stock-model"><h3>'+esc(t('Informations financières'))+'</h3><div class="stock-model-cost">'+financialSpecs.map(([k,v])=>'<span>'+esc(t(k))+'</span><strong>'+esc(v)+'</strong>').join('')+(i.cost_dzd==null&&i.cost_cad==null&&!['sold','returned'].includes(i.status)?'<span>'+esc(t('Valeur au coût'))+'</span><strong>'+esc(t('Taux manquant'))+'</strong>':'')+'</div></div>':'';
  const identityTools=[i.imei,i.imei2].map((code,n)=>code?'<div class="device-imei-row"><small>IMEI '+(n+1)+'</small><bdi>'+esc(code)+'</bdi><div class="device-imei-actions">'+btn(S.lang==='ar'?'نسخ':'Copier',async()=>{try{await navigator.clipboard.writeText(code);notify(S.lang==='ar'?'تم النسخ':'IMEI copié');}catch{notify(S.lang==='ar'?'تعذر النسخ':'Copie indisponible',true);}})+btn('QR / Code',()=>previewLabel({...i,imei:code}),'secondary',true)+btn(S.lang==='ar'?'تحقق':'Vérifier',()=>{const valid=/^\\d{15}$/.test(code)&&[...code].reduce((sum,c,k)=>{let n=Number(c)*(k%2?2:1);return sum+(n>9?n-9:n);},0)%10===0;notify(valid?(S.lang==='ar'?'صيغة IMEI صحيحة':'Format IMEI valide (contrôle local uniquement)'):(S.lang==='ar'?'IMEI غير صالح':'IMEI invalide'),!valid);})+'</div></div>':'').join('');
  const model={name:i.name,category:i.category,tracking:i.tracking,attributes:{storage:i.attributes?.storage,color:i.attributes?.color}};
  const another=owner()?'<button type="button" class="secondary" id="buy-again" data-model="'+esc(JSON.stringify(model))+'">'+esc(t('Acheter ce modèle'))+'</button>':'';
  const lot=owner()&&i.lot_id?'<button type="button" class="secondary" data-lot-open="'+esc(i.lot_id)+'">'+esc(t('Voir le lot'))+'</button>':'';
  const displayCost=i.commercial_country==='CA'?i.cost_cad:i.cost_dzd,displayCurrency=i.commercial_country==='CA'?'CAD':'DZD';
  const overview=dashboard.financial?'<div class="passport-kpis"><div><small>'+esc(t('Coût de revient'))+'</small><strong>'+esc(displayCost!=null?fmt(displayCost,displayCurrency):'—')+'</strong></div><div><small>'+esc(t('Prix proposé'))+'</small><strong>'+esc(i.suggested_minor!=null?fmt(i.suggested_minor,i.suggested_currency):t('Non défini'))+'</strong></div></div>':'';
  const margin=dashboard.financial&&displayCost!=null&&i.suggested_minor!=null&&i.suggested_currency===displayCurrency?'<div class="passport-margin"><span>'+esc(t('Marge prévisionnelle'))+'</span><strong>'+esc(fmt(Number(i.suggested_minor)-Number(displayCost),displayCurrency))+'</strong></div>':'';
  passport=section('Fiche produit','<div class="passport-premium"><div class="passport-top"><button type="button" class="secondary" id="device-close" aria-label="'+esc(S.lang==='ar'?'رجوع':'Retour')+'">‹</button></div><div class="passport-hero">'+stockModelImage(i.name)+'<div><h3>'+esc(i.name)+'</h3><small>'+esc([i.attributes?.storage,i.attributes?.color].filter(Boolean).join(' · '))+'</small><div>'+status(i.status)+'</div><small>'+esc(store?.name||'')+'</small></div></div>'+
   '<div class="device-identity-tools">'+identityTools+'</div>'+overview+margin+'<div class="device-passport-commerce">'+commerce+'</div>'+
   '<details class="device-action device-specs" open><summary>'+uiIcon('Stock')+'<span>'+esc(t('Détails du téléphone'))+'</span></summary><dl>'+specs.filter(([,v])=>v!=null&&v!=='').map(([k,v])=>'<div><dt>'+esc(t(k))+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl></details>'+
   (financeCard?'<details class="device-action"><summary>'+uiIcon('Caisses')+'<span>'+esc(t('Informations financières'))+'</span></summary>'+financeCard+'</details>':'')+
   '<div class="device-more">'+deviceInfo(i)+'<div class="toolbar">'+another+lot+'</div></div></div>');
 }
 if(selected)passport='<dialog id="device-window" class="device-window" aria-label="'+esc(t('Fiche produit'))+'">'+passport+'</dialog>';
 return section('Stock',controls+'<p class="stock-result" role="status">'+esc(stockNum(dashboard.quantity))+' '+esc(t('Articles correspondant aux filtres'))+' · '+visible.length+' / '+dashboard.count+' '+esc(t('Fiches affichées'))+'</p>'+passport+'<div id="stock-list"><div class="stock-bulk"><label><input type="checkbox" id="stock-select-all"> '+esc(t('Sélectionner la page'))+'</label><span id="stock-selected"></span><button type="button" class="secondary" id="stock-print" disabled>'+esc(t('Imprimer les étiquettes'))+'</button>'+(owner()&&S.s?'<button type="button" id="stock-sell" disabled>'+esc(t('Ajouter au panier de vente'))+'</button>':'')+'</div>'+(body||'<div class="empty">'+esc(t('Aucune donnée'))+'</div>')+'</div>'+stockPager(dashboard));
}
function viewTools(){
 return section('Contrôle IMEI local','<p>Vérification de la longueur et de la somme de contrôle. Ne certifie ni l’authenticité ni le blocage du téléphone. Aucun service externe.</p><form id="imei-tool"><label>IMEI<input id="imei-input" inputmode="numeric" maxlength="15" required></label><button type="submit">'+esc(t('Vérifier'))+'</button></form><output id="imei-result" aria-live="polite"></output>')+
 section('Calculateur de change','<p>Simulation locale, sans effet sur le taux du partenariat.</p><form id="fx-tool"><label>CAD<input type="number" id="fx-cad" min="0" step="0.01" required></label><label>DA/CAD<input type="number" id="fx-rate" min="0.000001" step="any" required></label><button type="submit">'+esc(t('Convertir'))+'</button></form><output id="fx-result" aria-live="polite"></output>')+
 section('Outils','<div class="quick-grid">'+[['Stock','Voir le stock'],['Achats','Importer facture fournisseur'],['Lots','Suivre les lots']].filter(([p])=>p!=='Achats'||owner()).map(([p,label])=>'<button type="button" class="quick-action" data-quick-page="'+p+'">'+uiIcon(p)+esc(t(label))+'</button>').join('')+'</div>');
}
async function viewStock(mode='stock'){
 if(!S.e)return emptyScope();
 if(mode==='purchase'&&!owner())return '<p>'+esc(t('Accès requis'))+'</p>';
 if(mode==='purchase')S.countryList125=await list('stock.country.list');
 const scopeKey=JSON.stringify([S.home?.account_id,S.e,S.p,S.s]);if(mode==='stock'&&S.stockScope!==scopeKey){S.stockScope=scopeKey;S.stockStore='';S.stockGroupKey=null;S.pages.delete(pageKey('inventory'));}
 const dashboard=mode==='stock'?await list('stock.inventory',{search:S.stockSearch,status:stockStatus(),location:S.stockDestination||'',category:S.stockCategory||'',stock_store:S.stockStore||null,group:S.stockGroupKey||null,after:cursor('inventory')}):null;
 const items=mode==='purchase'?await list('inventory',{after:cursor('purchases')}):dashboard.rows,ws=owner()&&mode==='purchase'?await list('wallets'):mode==='stock'&&owner()&&partner?await list('wallets'):[],ls=partner&&mode==='purchase'?await list('lots'):[];
 if(mode==='stock'&&S.openMatch){
  S.openMatch=false;
  const matches=items.filter(i=>identityMatches(i,S.stockSearch));
  S.device=matches.length===1?matches[0].id:'';
 }
 const scanAction='<button id="sell-scan" class="hub-action" type="button">'+uiIcon('Scanner')+'<span>'+esc(t('Scanner pour vendre'))+'</span></button>';
 if(mode==='stock'){S.stockPageRows=items;moduleSummary=stockOverview(dashboard);}
 let html=mode==='stock'?section('Recherche stock',form('Rechercher',field('search','IMEI / série / modèle','text',S.stockSearch,false,'placeholder="IMEI / série / modèle"'),(d)=>{const candidates=scanCandidates(d.search);S.stockSearch=candidates.length===1?candidates[0].code:d.search.trim();if(candidates.length===1){S.stockFilter='all';S.stockCategory=S.stockDestination=S.stockStore='';S.stockGrouped=false;}stockResetPage();S.openMatch=!!S.stockSearch;return null;})+btn('Scanner',smartScan)+(S.stockSearch?btn('Réinitialiser la recherche',()=>stockLookup()):''))+inventoryList(items,await deviceCommerce(items.find(i=>i.id===S.device)),dashboard):'';
 if(owner()){
  if(mode==='stock'&&S.s){const alerts=await list('stock.alerts');html+=section('Stock minimum',table(['Produit','Disponible','Minimum'],alerts.map(x=>[esc(x.product_name),esc(x.available),esc(x.minimum)]))+form('Enregistrer seuil',field('name','Produit')+field('category','Catégorie')+field('minimum','Minimum','number',1,true,'min="0.001" step="0.001"'),(d,k)=>mutations('stock.threshold',{...context(),...d,minimum:Number(d.minimum)},k)));}
  if(mode==='purchase'&&(!S.p||partner)){
   const catalog=await list('catalog',{search:S.catalogSearch||''}),history=await list('purchase.imports');
   moduleSummary=hub(tile('Factures importées',history.length,'Achats')+tile('Références catalogue',catalog.length,'Stock')+tile('Produits affichés',items.length,'Stock'),tabAction('Achat unitaire','Achat unitaire','Stock')+tabAction('Achat par lot','Achat par lot','Stock')+tabAction('Importer une facture','Factures','Achats'),pageCount);
   html+=section('Catalogue',form('Rechercher catalogue',field('catalog_search','Produit','text',S.catalogSearch||'',false),(d)=>{S.catalogSearch=d.catalog_search;return null;})+table(['Produit','Catégorie','Quantité','Coût moyen unitaire',''],catalog.map(x=>[esc(x.name),esc(x.category),esc(x.quantity),fmt(x.average_purchase_minor,x.currency),btn('Réutiliser',()=>{S.catalogChoice=x;tabState.set('Achats','Achat unitaire');})])));
   html+=purchaseCartMarkup(ls,ws)+section('Ajouter un produit',purchaseForm(ls,ws));
   html+=section('Importer facture fournisseur','<p class="muted">PDF texte ou CSV séparé par point-virgule. Vérifie les lignes proposées et confirme le fournisseur, la devise et le coût réel avant import. Aucun PDF n’est envoyé au serveur.</p>'+form('Lire facture','<label class="full">Fichier PDF / CSV<input type="file" name="file" accept=".pdf,.csv,.txt" required></label>'+selectMarkup('currency','Devise de la facture',curOpts,'CAD')+'<p id="invoice-diagnostic" class="full" role="status" aria-live="polite" style="white-space:pre-wrap;overflow-wrap:anywhere">Sélectionne une facture puis appuie sur Lire facture.</p>',async(d,k,fd)=>{const status=document.getElementById('invoice-diagnostic');const show=(message)=>{if(status)status.textContent=message;};let stage='Sélection du fichier';try{const file=fd.get('file');if(!file||!file.size)throw Error('Choisis un fichier non vide.');S.invoiceSupplier='';S.invoiceReference='';S.invoiceLines='';S.invoiceText='';const meta=file.name.match(/^INVOICE[_ -](\d+)[_ -]from[_ -](.+?)(?:[_ ]*\(\d+\))?[_ ]*\.pdf$/i);if(meta){S.invoiceReference=meta[1];S.invoiceSupplier=meta[2].replace(/_/g,' ').trim();}stage='Lecture '+file.name+' ('+file.size+' octets)';show(stage+'…');if(file.name.toLowerCase().endsWith('.pdf')){let timer;try{S.invoiceText=await Promise.race([extractPDF(file),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Délai de lecture PDF dépassé (30 s).')),30000);})]);}finally{clearTimeout(timer);}stage='Extraction des téléphones';show(stage+'…');S.invoiceLines=suggestRows(S.invoiceText,d.currency);if(!S.invoiceLines.trim())throw Error(S.invoiceText.trim()?'Texte PDF extrait, mais aucun IMEI et prix reconnus.':'Aucun texte extrait : PDF possiblement numérisé.');}else{if(file.size>500000)throw Error('Fichier trop grand.');S.invoiceText='';S.invoiceLines=await file.text();if(!S.invoiceLines.trim())throw Error('Fichier sans texte.');}show('Lecture terminée : '+S.invoiceLines.split('\n').filter(Boolean).length+' ligne(s).');await render();return null;}catch(e){const message=stage+' — '+(e?.name||'Erreur')+' : '+(e?.message||String(e));show(message);throw Error(message);}})+(S.invoiceText?details('Texte extrait','<pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(S.invoiceText)+'</pre>'):'')+form('Importer les lignes vérifiées',countryInput125(purchaseDefault125())+field('supplier','Fournisseur','text',S.invoiceSupplier||'')+field('invoice_reference','Référence facture','text',S.invoiceReference||'')+(S.p?selectMarkup('lot_id','Lot',[{v:'__auto__',label:'Créer automatiquement le lot'},...options(ls,'reference')],'__auto__')+selectMarkup('destination_enterprise_id','Destination du nouveau lot',partnerParties(),'',false):autoCash131(ws,{country:true}))+field('commercial_country','Pays de vente (si destination ambiguë)','text','',false,'maxlength="2" pattern="[A-Za-z]{2}"')+invoiceReview(S.invoiceLines)+'<label class="full inline-check"><input type="checkbox" name="verified" required> J’ai vérifié chaque ligne et son coût.</label>',async(d,k)=>{if(!purchaseEnabled125(d.purchase_country))throw Error('Active le pays de stockage.');const items=parseInvoiceRows(d.lines).map(x=>({...x,attributes:clean({...x.attributes,commercial_country:d.commercial_country||d.purchase_country})}));let lotId=d.lot_id;if(S.p&&lotId==='__auto__'){if(!d.destination_enterprise_id)throw Error('Choisis la destination du nouveau lot.');const reference='LOT-'+d.invoice_reference.trim();const existing=(await paged('lots')).filter(x=>x.reference===reference);if(existing.length)throw Error('Ce lot existe déjà. Sélectionne le lot existant avant de réessayer.');if(!confirm('Créer '+reference+' puis importer les achats ? En cas d’échec, le lot pourra être réutilisé.'))return null;await mutations('lot.create',{enterprise_id:S.e,partnership_id:S.p,destination_enterprise_id:d.destination_enterprise_id,reference},crypto.randomUUID());const created=(await paged('lots')).filter(x=>x.reference===reference);if(created.length!==1||!created[0].id)throw Error('Lot créé ou en attente : vérifie la liste des lots avant de réessayer.');lotId=created[0].id;}const r=await mutations('purchase.import',{...context(),supplier:d.supplier,invoice_reference:d.invoice_reference,purchase_country:d.purchase_country,create_lot:!S.p,lot_id:lotId,wallet_id:d.wallet_id,items},k);if(r){S.invoiceText=S.invoiceLines=S.invoiceSupplier=S.invoiceReference='';}return r;}));
   html+=pageTable('Entrées en stock',['Produit','IMEI ou série','Achat','Lot','Statut',''],items.map(i=>[esc(i.name),esc(deviceIdentity(i)),esc(fmt(i.purchase_cost_minor,i.purchase_currency)),esc(i.lot_reference||'—'),status(i.status),deviceLink(i.id,'Voir la fiche')]),pager('purchases',items));
   html+=pageTable('Historique achats',['Fournisseur','Facture','Articles','Date'],history.map(x=>[esc(x.supplier),esc(x.invoice_reference),esc(x.item_count),esc(date(x.created_at))]));
  }
  if(mode==='stock'&&stores.length)html+=section('Magasin',form('Ajouter',selectMarkup('id','Produit',options(items.filter(x=>x.status==='available'&&x.store_id)))+selectMarkup('store_id','Destination',options(stores)),(d,k)=>mutations('inventory.move',{...context(),...d,expected_store_id:items.find(x=>x.id===d.id)?.store_id},k)));
  if(partner){
   const targetOptions=S.home.partnerships.filter(x=>x.id!==S.p&&x.status==='active');
   if(mode==='stock'&&targetOptions.length&&partner.parties.some(x=>x.id===S.e)){
    let transferUI=form('Choisir destination',selectMarkup('target','Partenariat destination',options(targetOptions),S.transferTarget),(d)=>{S.transferTarget=d.target;return null;});
    if(targetOptions.some(x=>x.id===S.transferTarget)){
     const targetScope={enterprise_id:S.e,partnership_id:S.transferTarget};
     const targetDeal=await read('partnership',targetScope);
     if(targetDeal.parties.some(x=>x.id===S.e)){
      const [targetLots,targetWallets]=await Promise.all([read('lots',targetScope),read('wallets',targetScope)]);
      const candidateLots=targetLots.filter(x=>x.status==='received'&&x.source_enterprise_id===S.e&&x.destination_enterprise_id===S.e&&x.contract_version===targetDeal.active_version);
      transferUI+=form('Demander transfert',selectMarkup('inventory_id','Produit',options(items.filter(x=>x.status==='available'&&x.store_id&&x.tracking==='serial'&&Number(x.remaining)===1)))+fixedCash131('wallet_id',ws,'DZD')+selectMarkup('target_lot_id','Lot destination',options(candidateLots,'reference'))+fixedCash131('target_wallet_id',targetWallets,'DZD')+coin('amount','Prix convenu DZD'),(d,k)=>mutations('transfer.create',{enterprise_id:S.e,partnership_id:S.p,target_partnership_id:S.transferTarget,...d,amount_minor:amount(d.amount)},k));
     }else transferUI+='<p class="muted">Sélectionne une entreprise commune aux deux partenariats.</p>';
    }
    html+=section('Transfert entre partenariats','<p class="muted">Stock sérialisé en Algérie, même commerçant, vente et achat au prix convenu. Toutes les parties doivent confirmer.</p>'+transferUI);
   }
   if(mode==='purchase'){const supplierItems=items.filter(x=>['available','incident'].includes(x.status)&&x.tracking==='serial'&&Number(x.remaining)===1);
   const supplierFields=selectMarkup('inventory_id','Produit',options(supplierItems))+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+field('supplier','Fournisseur')+note('reason','Motif',true);
   const supplierHistory=await list('supplier.history');
   html+=section('Retour fournisseur','<p class="muted">Retour d’un produit non vendu. Indique uniquement le remboursement réellement reçu, dans la devise d’achat. Tous les propriétaires confirment.</p>'+form('Demander remboursement',supplierFields+coin('refund','Montant remboursé'),(d,k)=>{const item=supplierItems.find(x=>x.id===d.inventory_id),w=cashFor131(ws,item?.purchase_currency,d.party_id);if(!w)throw Error(t('Aucune caisse compatible.'));return request('supplier_resolve',{...d,wallet_id:w.id,decision:'refund',refund_minor:amount(d.refund)},k);}));
   html+=section('Remplacement fournisseur',form('Demander remplacement',supplierFields+field('new_imei','Nouvel IMEI','text','',false,'inputmode="numeric" maxlength="15"')+field('new_imei2','Nouvel IMEI 2 (facultatif)','text','',false,'inputmode="numeric" maxlength="15" pattern="[0-9]{15}"')+field('new_serial','Nouvelle série','text','',false),(d,k)=>request('supplier_resolve',{...d,decision:'replacement'},k)));
   html+=section('Historique fournisseur',table(['Fournisseur','Opération','Ancien IMEI / série','Nouvel IMEI / série','Remboursement','Motif'],supplierHistory.map(x=>[esc(x.supplier),esc(x.decision==='refund'?'Retour':'Remplacement'),esc([x.old_imei,x.old_imei2].filter(Boolean).join(' / ')||x.old_serial),esc([x.new_imei,x.new_imei2].filter(Boolean).join(' / ')||x.new_serial),fmt(x.refund_minor,x.currency),esc(x.reason)])));
   }
   if(mode==='stock'){html+=section('Incident',form('Ajouter',selectMarkup('id','Produit',options(items.filter(x=>x.status==='available'||x.status==='transit')))+note('note','Note',true),(d,k)=>mutations('incident.report',{...context(),...d},k)));
   html+=section('Perte',form('Demander confirmation',selectMarkup('inventory_id','Produit',options(items.filter(x=>x.status==='incident'&&!x.incident_resolution))),(d,k)=>request('resolve_incident',{...d,decision:'loss'},k)));
   html+=section('Perte exceptionnelle',form('Demander confirmation',selectMarkup('inventory_id','Produit',options(items.filter(x=>x.status==='incident'&&!x.incident_resolution)))+partner.parties.map((x,i)=>field('loss'+i,x.name+' — pertes %','number',0,true,'min="0" max="100" step="0.01"')).join('')+note('note','Motif',true),(d,k)=>{const loss_shares=partner.parties.map((x,i)=>({party_id:x.id,loss_bps:Math.round(Number(d['loss'+i])*100)}));if(loss_shares.reduce((n,x)=>n+x.loss_bps,0)!==10000)throw Error('La répartition doit totaliser 100 %.');return request('resolve_incident',{inventory_id:d.inventory_id,decision:'loss',loss_shares,note:d.note},k)}));
   html+=section('Réparation',form('Demander confirmation',selectMarkup('inventory_id','Produit',options(items.filter(x=>x.status==='incident'&&!x.incident_resolution)))+autoCash131(ws,{party:true})+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+coin('amount','Montant')+selectMarkup('payment_source','Source',[option('common',t('Commun')),option('advance',t('Avance')),option('capital',t('Capital'))],'common'),(d,k)=>request('resolve_incident',{...d,decision:'repair',amount_minor:amount(d.amount)},k)));
   }
  }
 }
 return html;
}
const cartScope=()=>JSON.stringify([S.home?.account_id,S.e,S.p,S.s]);
function saleCartState(){const key=cartScope();if(!S.saleCarts.has(key))S.saleCarts.set(key,{lines:[],paid:'0',wallet:'',customer:'',due:'',search:'',full:true});return S.saleCarts.get(key);}
function saleCartMarkup(items,customers,ws){
 const st=saleCartState(),eligible=items.filter(x=>x.status==='available'&&(!owner()||x.store_id===S.s));
 if(st.customer&&!customers.some(c=>c.id===st.customer))st.customer='';
 S.cartInputs={items:eligible,customers,ws};st.wallet=ws.length===1?ws[0].id:'';
 return section('Panier de vente','<div id="sale-cart" class="cart-workspace"><div class="cart-search"><label>'+esc(t('Ajouter un produit'))+'<input data-cart-search type="search" placeholder="IMEI / série / produit" value="'+esc(st.search)+'"></label><button type="button" data-cart-action="find" class="secondary">'+uiIcon('Stock')+esc(t('Rechercher'))+'</button><button type="button" data-cart-action="scan" class="secondary">'+uiIcon('Scanner')+esc(t('Scanner'))+'</button></div><div data-cart-results class="cart-results"></div><div data-cart-lines></div><div class="cart-payment"><p class="muted">'+esc(ws.length===1?t('Caisse automatique')+' · '+ws[0].currency:t('Aucune caisse compatible.'))+'</p><div class="client-picker"><label><span data-client-rule>'+esc(t('Client facultatif'))+'</span><select data-cart-field="customer"><option value="">'+esc(t('Choisir'))+'</option>'+customers.map(c=>'<option value="'+esc(c.id)+'" '+(st.customer===c.id?'selected':'')+'>'+esc(clientText(c))+'</option>').join('')+'</select></label>'+clientButton()+'</div><label class="inline-check"><input type="checkbox" data-cart-field="full" '+(st.full?'checked':'')+'> '+esc(t('Encaissement intégral'))+'</label><label>'+esc(t('Nouvel encaissement'))+'<input data-cart-field="paid" inputmode="decimal" value="'+esc(st.paid)+'" '+(st.full?'disabled':'')+'></label><label>'+esc(t('Échéance si crédit'))+'<input type="date" data-cart-field="due" value="'+esc(st.due)+'"></label></div><p class="muted">'+esc(t('Une caisse, un magasin et un partenariat par panier. Les acomptes et réservations utilisent la vente unitaire.'))+'</p><div data-cart-summary class="cart-summary" aria-live="polite"></div><p data-cart-message class="muted" role="status"></p><button class="cart-commit" data-cart-action="commit" type="button">'+esc(t('Valider le panier'))+'</button></div>');
}
function bindSaleCart(){
 const root=$('sale-cart');if(!root)return;
 const key=cartScope(),st=saleCartState(),inputs=S.cartInputs;let choices=inputs.items,busy=false;
 const $c=q=>root.querySelector(q),msg=value=>{$c('[data-cart-message]').textContent=value;};
 const currency=()=>inputs.ws.find(w=>w.id===st.wallet)?.currency||'';
 const decimal=n=>String(n/100n)+'.'+String(n%100n).padStart(2,'0');
 const multiple=()=>st.lines.length>1||st.lines.some(l=>Number(l.quantity)>1);
 const refreshTotals=()=>{
  const rule=required=>{$c('[data-client-rule]').textContent=t(required?'Client obligatoire':'Client facultatif');$c('[data-cart-field=customer]').required=required;};
  rule(multiple());
  try{const sum=st.lines.reduce((a,x)=>a+cartMinor(x.price),0n);if(st.full){st.paid=decimal(sum);$c('[data-cart-field=paid]').value=st.paid;}const plan=planCart(st.lines,st.paid),cur=currency();rule(multiple()||plan.due>0n);$c('[data-cart-summary]').innerHTML=tile('Total',fmt(plan.total,cur),'Ventes')+tile('Encaissé',fmt(plan.paid,cur),'Caisses')+tile('Reste',fmt(plan.due,cur),'Confirmations');$c('[data-cart-action=commit]').disabled=busy||!navigator.onLine||!st.wallet||(multiple()&&!st.customer)||(plan.due>0n&&(!st.customer||!st.due));}
  catch{$c('[data-cart-summary]').innerHTML='<p class="muted">'+esc(t(st.lines.length?'Vérifie les prix et quantités.':'Panier vide'))+'</p>';$c('[data-cart-action=commit]').disabled=true;}
 };
 const drawResults=()=>{$c('[data-cart-results]').innerHTML=choices.length?'<label>'+esc(t('Produits disponibles'))+'<select data-cart-choice><option value="">'+esc(t('Choisir'))+'</option>'+choices.map(i=>'<option value="'+esc(i.id)+'">'+esc(i.name+' · '+deviceIdentity(i))+'</option>').join('')+'</select></label><button type="button" class="secondary" data-cart-action="add">'+esc(t('Ajouter'))+'</button>':'<p class="muted">'+esc(t('Aucune donnée'))+'</p>';};
 const drawLines=()=>{$c('[data-cart-lines]').innerHTML=st.lines.length?'<div class="cart-lines-head"><h3>'+esc(t('Articles'))+' ('+st.lines.length+')</h3><div class="cart-price-all"><input aria-label="Prix commun" data-cart-common inputmode="decimal" placeholder="Prix commun"><button type="button" class="secondary" data-cart-action="common">'+esc(t('Appliquer'))+'</button></div></div>'+st.lines.map((x,index)=>'<article class="cart-line" data-index="'+index+'"><div class="cart-line-title"><strong>'+esc(x.name)+'</strong><small>'+esc(x.code)+'</small></div><label>'+esc(t('Quantité'))+'<input type="number" min="0.001" step="0.001" data-line-field="quantity" value="'+esc(x.quantity)+'" '+(x.tracking==='serial'?'disabled':'')+'></label><label>'+esc(t('Prix total'))+'<input inputmode="decimal" data-line-field="price" value="'+esc(x.price)+'"></label><button type="button" class="secondary" data-cart-action="remove" aria-label="'+esc(t('Retirer')+' '+x.name)+'">✕</button></article>').join(''):'<p class="empty">'+esc(t('Ajoute les articles à vendre.'))+'</p>';refreshTotals();};
 const add=i=>{if(!i)return;if(st.lines.some(x=>x.id===i.id)){msg(t('Produit déjà présent dans le panier.'));return;}if(st.lines.length>=100){msg(t('Maximum 100 articles.'));return;}st.lines.push({id:i.id,name:i.name,code:deviceIdentity(i),tracking:i.tracking,remaining:i.remaining,quantity:'1',price:i.suggested_minor&&inputs.ws.length===1&&inputs.ws[0].currency===i.suggested_currency?decimal(BigInt(i.suggested_minor)):''});msg('');drawLines();};
 const search=async(scan)=>{const q=scan?await scanCode():$c('[data-cart-search]').value.trim();if(!q)return;st.search=q;$c('[data-cart-search]').value=q;const result=await list('inventory',{search:q,status:'available',store_only:true});if(cartScope()!==key||!root.isConnected)return;choices=result.filter(i=>i.status==='available'&&(!owner()||i.store_id===S.s));drawResults();if(scan){const match=choices.find(i=>identityMatches(i,q));if(match)add(match);else msg(t('Produit introuvable ou indisponible dans ce magasin.'));}};
 root.addEventListener('input',ev=>{const x=ev.target;const k=x.dataset.cartField;if(k){st[k]=k==='full'?x.checked:x.value;if(k==='full')$c('[data-cart-field=paid]').disabled=x.checked;refreshTotals();}const f=x.dataset.lineField;if(f){const line=st.lines[Number(x.closest('[data-index]').dataset.index)];if(line){line[f]=x.value;refreshTotals();}}});
 root.addEventListener('click',async ev=>{const b=ev.target.closest('[data-cart-action]');if(!b||busy)return;const action=b.dataset.cartAction;try{
  if(action==='add')add(choices.find(i=>i.id===$c('[data-cart-choice]')?.value));
  else if(action==='remove'){st.lines.splice(Number(b.closest('[data-index]').dataset.index),1);drawLines();}
  else if(action==='common'){const price=$c('[data-cart-common]').value;cartMinor(price);for(const line of st.lines)line.price=price;drawLines();}
  else if(action==='find'||action==='scan'){busy=true;await search(action==='scan');}
  else if(action==='commit'){const plan=planCart(st.lines,st.paid);if(multiple()&&!st.customer)throw Error(t('Client obligatoire'));if(plan.due>0n&&(!st.customer||!st.due))throw Error(t('Client et échéance requis pour le crédit.'));if(!st.wallet)throw Error(t('Aucune caisse compatible.'));if(!confirm(t('Confirmer définitivement le panier ?')+' '+fmt(plan.total,currency())))return;busy=true;root.inert=true;const data={...context(),wallet_id:st.wallet,customer_id:st.customer||null,due_date:plan.due>0n?st.due:null,lines:plan.lines};const result=await mutations('sale.batch',data,crypto.randomUUID());if(result){S.saleCarts.delete(key);if(cartScope()===key){notify(t('Panier enregistré.')+' '+fmt(result.total_minor,result.currency));tabState.set('Ventes','Liste');await render();}}}
 }catch(err){msg(err.message);notify(err.message,true);}finally{busy=false;root.inert=false;refreshTotals();}});
 drawResults();drawLines();
}
async function viewSales(){
 if(!S.e)return emptyScope();
 if(!S.s){
  if(!owner())return emptyScope();
  const sales=await paged('sales'),active=sales.filter(x=>!x.cancelled_at);
  moduleSummary=hub(tile('Ventes affichées',active.length,'Ventes')+currencySums(active,'paid_minor').map(([cur,v])=>tile('Encaissé '+cur,fmt(v,cur),'Caisses')).join(''),
   '<button id="sell-scan" class="hub-action" type="button">'+uiIcon('Scanner')+'<span>'+esc(t('Scanner pour vendre'))+'</span></button>'+tabAction('Stock','Stock','Stock'),pageCount);
  return section('Ventes','<p>'+esc(t('Ouvre la fiche d’un téléphone pour enregistrer une vente.'))+'</p>')+
   pageTable('Ventes',['Produit','Client','Date','Prix de vente','Encaissé','Dette'],sales.map(x=>[x.devices?.length?x.devices.map(i=>deviceLink(i.id,[i.name,i.imei||i.serial].filter(Boolean).join(' · '))).join(' '):esc(salesIdentity(x)),esc(x.customer),esc(date(x.created_at)),fmt(x.total_minor,x.currency),fmt(x.paid_minor,x.currency),x.cancelled_at?'Annulée':fmt(BigInt(x.total_minor)-BigInt(x.paid_minor)-BigInt(x.written_off_minor||0),x.currency)]),pager('sales',sales));
 }
 const [sales,inventory,customers,allWallets]=await Promise.all([paged('sales'),list('inventory',{store_only:true}),read('client.search',context()),list('sale_wallets')]);
 const ws=allWallets.filter(w=>w.currency===purchaseCurrency125(stores.find(x=>x.id===S.s)?.country));
 const items=inventory.filter(x=>(x.status==='available'||x.status==='reserved')&&(!owner()||x.store_id===S.s));
 const activeSales=sales.filter(x=>!x.cancelled_at);const billed=currencySums(activeSales,'total_minor');const paid=currencySums(activeSales,'paid_minor');moduleSummary=hub(tile('Ventes affichées',activeSales.length,'Ventes')+billed.map(([cur,v])=>tile('Facturé '+cur,fmt(v,cur),'Ventes')).join('')+paid.map(([cur,v])=>tile('Encaissé '+cur,fmt(v,cur),'Caisses')).join('')+tile('Ventes à crédit',activeSales.filter(x=>BigInt(x.total_minor)>BigInt(x.paid_minor)+BigInt(x.written_off_minor||0)).length,'Confirmations'),'<button id="sell-scan" class="hub-action" type="button">'+uiIcon('Scanner')+'<span>'+esc(t('Scanner pour vendre'))+'</span></button>'+tabAction('Nouvelle vente','Nouvelle vente','Ventes')+tabAction('Clients','Clients et paiements','Entreprises'),pageCount);
 let html=pageTable('Ventes',['Produit','Client','Date','Prix de vente','Encaissé','Dette',''],sales.map(x=>[x.devices?.length?x.devices.map(i=>deviceLink(i.id,[i.name,i.imei||i.serial].filter(Boolean).join(' · '))).join(' '):esc(salesIdentity(x)),esc(x.customer),esc(date(x.created_at)),fmt(x.total_minor,x.currency),fmt(x.paid_minor,x.currency),x.cancelled_at?'Annulée':fmt(BigInt(x.total_minor)-BigInt(x.paid_minor)-BigInt(x.written_off_minor||0),x.currency),btn('Imprimer reçu',()=>printReceipt(x))]),pager('sales',sales));
 if(sales.length)html+=section('Échéancier',form('Consulter',selectMarkup('sale_id','Ventes',sales.map(x=>option(x.id,x.customer+' · '+salesIdentity(x)+' · '+fmt(x.total_minor,x.currency)))),async d=>{const rows=await list('credit.schedule',{sale_id:d.sale_id});notify(rows.length?rows.map(x=>x.due_date+' — '+fmt(BigInt(x.amount_minor)-BigInt(x.paid_minor))+(x.cancelled?' · annulée':x.due_date<new Date().toISOString().slice(0,10)&&BigInt(x.amount_minor)>BigInt(x.paid_minor)?' · en retard':'')).join('\n'):'Aucun échéancier détaillé');return null;}));
 html+=clientSection(owner()?await read('client.rules',{enterprise_id:S.e,store_id:S.s}):{});
 html=saleCartMarkup(items,customers,ws)+section('Vendre',form('Enregistrer la vente',selectMarkup('inventory_id','Produit',options(items))+clientSelector(customers)+fixedCash131('wallet_id',ws,purchaseCurrency125(stores.find(x=>x.id===S.s)?.country))+field('quantity','Quantité','number',1,true,'min="0.001" step="0.001"')+coin('amount','Prix de vente')+coin('paid','Nouvel encaissement (hors acompte)')+field('due_date','Échéance','date','',false)+field('warranty','Garantie','text','',false)+note('schedule','Échéancier facultatif — une ligne YYYY-MM-DD;montant'),(d,k)=>{let schedule=d.schedule.trim()?d.schedule.trim().split(/\n/).map(line=>{const [due_date,v]=line.split(';').map(x=>x.trim());if(!/^\d{4}-\d{2}-\d{2}$/.test(due_date)||!v)throw Error('Format échéancier : YYYY-MM-DD;montant');return {due_date,amount_minor:amount(v)}}):null;delete d.schedule;if(!d.customer_id&&(Number(d.quantity)>1||amount(d.amount)!==amount(d.paid)||d.due_date||schedule))throw Error('Un client identifié est obligatoire pour plusieurs articles, un crédit ou un échéancier.');return mutations('sale.create',{...context(),...d,quantity:Number(d.quantity),amount_minor:amount(d.amount),paid_minor:amount(d.paid),...(schedule?{schedule}:{})},k);}))+html;
 html+=section('Paiement',form('Ajouter',selectMarkup('sale_id','Ventes',sales.filter(s=>!s.cancelled_at&&BigInt(s.total_minor)>BigInt(s.paid_minor)+BigInt(s.written_off_minor||0)).map(s=>option(s.id,s.customer+' · '+salesIdentity(s)+' · '+fmt(BigInt(s.total_minor)-BigInt(s.paid_minor)-BigInt(s.written_off_minor||0),s.currency))))+coin('amount','Montant'),(d,k)=>mutations('payment.add',{...context(),sale_id:d.sale_id,amount_minor:amount(d.amount)},k)));
 html+=section('Réservation',form('Ajouter',selectMarkup('id','Produit',options(items.filter(x=>x.status==='available')))+clientSelector(customers,true)+field('expires','Date expiration','datetime-local')+coin('deposit','Acompte')+fixedCash131('wallet_id',ws,purchaseCurrency125(stores.find(x=>x.id===S.s)?.country)),(d,k)=>mutations('reservation.create',{...context(),id:d.id,customer_id:d.customer_id,expires_at:new Date(d.expires).toISOString(),deposit_minor:amount(d.deposit),wallet_id:d.wallet_id||null},k))+form('Annuler réservation',selectMarkup('id','Produit',options(items.filter(x=>x.status==='reserved'))),(d,k)=>mutations('reservation.cancel',{...context(),id:d.id},k)));
 if(owner()){
  const privateWallets=await read('wallets',{enterprise_id:S.e});
  const deposits=await list('reservation.deposits');
  html+=section('Acomptes',table(['Client','Montant','Échéance','Statut',''],deposits.map(x=>[esc(x.customer),fmt(x.amount_minor,x.currency),esc(date(x.expires_at)),esc(({held:'Détenu',applied:'Appliqué',refunded:'Remboursé'})[x.status]||x.status),x.status==='held'&&x.refundable?btn('Rembourser',()=>S.p?request('deposit_refund',{reservation_id:x.reservation_id,party_id:x.enterprise_id},crypto.randomUUID()):mutations('reservation.refund_personal',{enterprise_id:S.e,reservation_id:x.reservation_id},crypto.randomUUID())):'—'])));
  html+=section('Reprise — stock privé',form('Enregistrer la vente et la reprise',selectMarkup('inventory_id','Produit vendu',options(items))+clientSelector(customers,true)+fixedCash131('sale_wallet_id',ws,'DZD')+fixedCash131('personal_wallet_id',privateWallets,'DZD')+coin('sale','Prix de vente')+coin('trade','Valeur reprise')+field('trade_name','Produit repris')+field('trade_category','Catégorie','text','Téléphone')+field('trade_imei','IMEI repris','text','',false,'inputmode="numeric" maxlength="15"')+field('trade_serial','Numéro de série','text','',false),(d,k)=>mutations('exchange.private',{...context(),...d,sale_minor:amount(d.sale),trade_minor:amount(d.trade)},k)));
 }
 if(owner()&&partner){
  const correctionOptions=sales.filter(x=>!x.cancelled_at&&BigInt(x.written_off_minor||0)===0n).map(x=>option(x.id,x.customer+' · '+salesIdentity(x)+' · '+fmt(x.total_minor,x.currency)+' · Encaissé '+fmt(x.paid_minor,x.currency)));
  html+=section('Correction de vente','<p class="muted">Nouveau prix dans la devise de la vente. Les paiements existants restent inchangés. Si un solde reste à payer, indique la nouvelle échéance ou un échéancier. Tous les propriétaires confirment.</p>'+form('Demander correction',selectMarkup('sale_id','Ventes',correctionOptions)+selectMarkup('party_id','Entreprise vendeuse',partnerParties(),S.e)+coin('new_amount','Nouveau prix de vente')+field('due_date','Nouvelle échéance','date','',false)+note('schedule','Nouvel échéancier facultatif — une ligne YYYY-MM-DD;montant')+note('reason','Motif',true),(d,k)=>{let schedule=d.schedule.trim()?d.schedule.trim().split(/\n/).map(line=>{const [due_date,v]=line.split(';').map(x=>x.trim());if(!/^\d{4}-\d{2}-\d{2}$/.test(due_date)||!v)throw Error('Format échéancier : YYYY-MM-DD;montant');return {due_date,amount_minor:amount(v)}}):[];return request('correct_sale',{sale_id:d.sale_id,party_id:d.party_id,new_amount_minor:amount(d.new_amount),due_date:d.due_date,schedule,reason:d.reason},k);})+form('Historique corrections',selectMarkup('sale_id','Ventes',sales.map(x=>option(x.id,x.customer+' · '+salesIdentity(x)+' · '+fmt(x.total_minor,x.currency)))),async d=>{const rows=await list('sale.corrections',{sale_id:d.sale_id});const cur=sales.find(x=>x.id===d.sale_id)?.currency;notify(rows.length?rows.map(x=>date(x.created_at)+' : '+fmt(x.old_amount_minor,cur)+' → '+fmt(x.new_amount_minor,cur)+' · '+x.reason).join('\n'):'Aucune correction');return null;}));
 }
 if(owner())html+=section('Créance irrécouvrable',form(S.p?'Demander confirmation':'Confirmer impayé',selectMarkup('sale_id','Ventes',sales.filter(x=>!x.cancelled_at&&BigInt(x.total_minor)>BigInt(x.paid_minor)+BigInt(x.written_off_minor||0)).map(x=>option(x.id,x.customer+' · '+salesIdentity(x)+' · '+fmt(BigInt(x.total_minor)-BigInt(x.paid_minor),x.currency))))+note('reason','Motif',true),(d,k)=>S.p?request('writeoff',{sale_id:d.sale_id,party_id:S.e,reason:d.reason},k):mutations('sale.writeoff_personal',{enterprise_id:S.e,sale_id:d.sale_id,reason:d.reason},k)));
 if(owner())html+=section('Annulation',form(S.p?'Demander confirmation':'Annulation',selectMarkup('sale_id','Ventes',sales.filter(s=>!s.cancelled_at).map(s=>option(s.id,s.customer+' · '+salesIdentity(s)+' · '+fmt(s.total_minor,s.currency)))),(d,k)=>S.p?request('cancel_sale',{sale_id:d.sale_id,party_id:S.e},k):mutations('sale.cancel_personal',{enterprise_id:S.e,sale_id:d.sale_id},k)));
 return html;
}
function printReceipt(s){const w=window.open('','_blank','width=500,height=700');if(!w){notify('Autorise les fenêtres contextuelles pour imprimer.',true);return;}w.document.title='Stock Phone — Reçu';const body=w.document.body;for(let val of ['Stock Phone — reçu',s.id,...(s.product?[s.product]:[]),date(s.created_at),s.customer,'Total : '+fmt(s.total_minor,s.currency),'Payé : '+fmt(s.paid_minor,s.currency),'Impayé constaté : '+fmt(s.written_off_minor||0,s.currency),'Reste : '+fmt(BigInt(s.total_minor)-BigInt(s.paid_minor)-BigInt(s.written_off_minor||0),s.currency)]){const p=w.document.createElement('p');p.textContent=val;body.append(p);}w.print();}
function capitalFxRate(v){const rate=String(v??'').trim().replace(',','.');if(!/^\d{1,7}(\.\d{1,6})?$/.test(rate)||Number(rate)<=0||Number(rate)>1000000)throw Error('Taux CAD → DZD invalide.');return rate;}
function localDate(){const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);}
function bindCapitalFx(){for(const out of document.querySelectorAll('[data-transfer-rate]')){const f=out.closest('form');const update=()=>{try{const cad=Number(amount(f.elements.cad.value)),dzd=Number(amount(f.elements.dzd.value));out.textContent=cad>0&&dzd>0?(dzd/cad).toLocaleString(S.lang==='ar'?'ar-DZ':'fr-CA',{maximumFractionDigits:6})+' DA/CAD':'—';}catch{out.textContent='—';}};f.addEventListener('input',update);update();}for(const out of document.querySelectorAll('[data-capital-preview]')){const f=out.closest('form');if(!f)continue;const update=()=>{if(f.elements.wallet_id&&f.elements.initial_rate){const isCad=/\bCAD\b/.test(f.elements.wallet_id.selectedOptions[0]?.text||'');f.elements.initial_rate.required=isCad;f.elements.initial_rate.parentElement.firstChild.textContent=t(isCad?'Taux initial CAD → DZD':'Taux initial CAD → DZD (si connu)');f.elements.effective_date.required=isCad||!!f.elements.initial_rate.value.trim();}try{const rate=Number(capitalFxRate(f.elements.initial_rate?.value));const amountMinor=out.dataset.amount?Number(out.dataset.amount):Number(amount(f.elements.amount.value));const currency=out.dataset.currency||f.elements.wallet_id?.selectedOptions[0]?.text.match(/\b(CAD|DZD)\b/)?.[1];out.textContent=currency==='CAD'?fmt(Math.round(amountMinor*rate),'DZD'):currency==='DZD'?fmt(Math.round(amountMinor/rate),'CAD'):'—';}catch{out.textContent='—';}};f.addEventListener('input',update);f.addEventListener('change',update);update();}}
function request(operation,payload,k){return mutations('approval.request',{partnership_id:S.p,operation,payload:clean(payload)},k);}
async function viewWallets(){
 if(!owner())return emptyScope();
 let f=S.p&&partner?.status==='active'?await list('finance.overview'):null;let ws=f?.wallets||await list('wallets');if(!ws.length&&S.p){const scoped=await list('wallets');ws=scoped.filter(w=>w.partnership_id===S.p);}moduleSummary=hub(currencySums(ws,'balance').map(([cur,v])=>tile('Solde '+cur,fmt(v,cur),'Caisses',pageCount)).join('')+tile('Caisses affichées',ws.length,'Caisses'),tabAction('Nouvelle mise de fonds','Mises de fonds','Caisses')+(S.p?tabAction('Transfert CAD/DZD','Change','Caisses'):''),ws.length>=50?pageCount:'');let html=pageTable('Caisses',['Caisse','Titulaire','Devise','Solde'],ws.map(x=>[esc(x.name),esc(partner?.parties.find(p=>p.id===x.enterprise_id)?.name||S.home.enterprises.find(p=>p.id===x.enterprise_id)?.name||'—'),esc(x.currency),fmt(x.balance,x.currency)+(x.ledger_balance!=null&&x.ledger_balance!==x.balance?' ⚠':'')]));
 html+='<p class="muted">'+esc(t('Caisses automatiques')+' · CAD / DZD')+'</p>';
 if(!S.p)return html+section('Apport',form('Ajouter',autoCash131(ws)+coin('amount','Montant'),(d,k)=>mutations('wallet.personal_fund',{enterprise_id:S.e,wallet_id:d.wallet_id,amount_minor:amount(d.amount)},k)));
 if(!partner)return html;
 if(f)html=section('Mises de fonds',fundingCards(f)+pageAction('Confirmations en attente : '+(f.pending??0),'Confirmations'))+html;
 if(partner.status!=='active')return html+'<p class="muted">Active le contrat avant tout mouvement commun.</p>';
 if(ws.length){
 
 const capitalWallets=ws.filter(w=>['CAD','DZD'].includes(w.currency));
 if(capitalWallets.length)html+=section('Enregistrer une mise de fonds','<p class="muted">'+esc(t('Apport en CAD : taux convenu obligatoire. Apport en DZD : taux facultatif avant le transfert réel vers le Canada.'))+'</p>'+form('Demander confirmation',autoCash131(capitalWallets,{party:true})+selectMarkup('party_id','Partie concernée',partnerParties(),S.e)+coin('amount','Montant','')+field('initial_rate','Taux initial CAD → DZD (si connu)','text','',false,'inputmode="decimal"')+field('effective_date','Date du taux','date',localDate(),true,'max="'+localDate()+'"')+'<label class="full">'+esc(t('Contre-valeur indicative'))+'<output class="capital-preview" data-capital-preview>—</output></label>',(d,k)=>{const w=capitalWallets.find(x=>x.id===d.wallet_id);if(!w)throw Error(t('Aucune caisse compatible.'));const rate=w.currency==='CAD'||d.initial_rate.trim()?capitalFxRate(d.initial_rate):null;return request('capital',{wallet_id:d.wallet_id,party_id:d.party_id,amount_minor:amount(d.amount),initial_rate:rate,effective_date:rate?d.effective_date:null},k);}));
 html+=section('Opération',form('Demander confirmation',selectMarkup('operation','Nature du mouvement',[option('advance','Avance à rembourser'),option('withdraw_capital','Retrait de capital'),option('withdraw_profit','Retrait de bénéfices'),option('advance_repay','Remboursement d’une avance')],'advance')+autoCash131(ws,{party:true})+selectMarkup('party_id','Partie concernée',partnerParties(),S.e)+coin('amount','Montant'),(d,k)=>request(d.operation,{wallet_id:d.wallet_id,party_id:d.party_id,amount_minor:amount(d.amount)},k)));
 }
 html+=section('Transfert CAD/DZD',form('Demander confirmation',selectMarkup('wallet_id','Titulaire source',ws.filter(w=>w.currency==='DZD').map(w=>option(w.id,partner.parties.find(p=>p.id===w.enterprise_id)?.name||w.name)))+selectMarkup('destination_wallet_id','Titulaire destination',ws.filter(w=>w.currency==='CAD').map(w=>option(w.id,partner.parties.find(p=>p.id===w.enterprise_id)?.name||w.name)))+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+coin('dzd','Montant DZD')+coin('cad','Montant CAD')+selectMarkup('purpose','Destination du transfert',[option('recover_cost',t('Récupération coût')),option('profit',t('Bénéfices')),option('other',t('Autre'))]),(d,k)=>request('fx',{...d,cad_minor:amount(d.cad),dzd_minor:amount(d.dzd)},k)));
 const inv=await list('inventory');
const fxHistory=await paged('fx.history'),fxRows=fxHistory.rows||[],valuation=fxHistory.valuation||{},capitalRows=valuation.rows||[];
 const eligible=capitalRows.filter(c=>c.currency==='DZD'&&BigInt(c.remaining_dzd_minor||0)>0n),dest=ws.filter(w=>w.currency==='CAD');
 html+=section('Transférer une mise de fonds DZD vers CAD','<p class="muted">'+esc(t('Sélectionne un apport DZD confirmé, puis les montants réellement envoyés et reçus. Tous les partenaires doivent confirmer. Aucun nouvel apport n’est créé.'))+'</p>'+(eligible.length&&dest.length?form('Demander confirmation',selectMarkup('capital_entry_id','Mise de fonds DZD',eligible.map(c=>option(c.id,(partner.parties.find(p=>p.id===c.party_id)?.name||'—')+' · '+(ws.find(w=>w.id===c.wallet_id)?.name||'')+' · '+fmt(c.remaining_dzd_minor,'DZD')+' '+t('non convertis'))))+selectMarkup('destination_wallet_id','Titulaire destination (CAD)',dest.map(w=>option(w.id,partner.parties.find(p=>p.id===w.enterprise_id)?.name||w.name)))+coin('dzd','Montant réellement envoyé (DZD)')+coin('cad','Montant réellement reçu (CAD)')+'<label class="full">'+esc(t('Taux réel DZD/CAD'))+'<output class="capital-preview" data-transfer-rate>—</output></label>',(d,k)=>{const c=eligible.find(c=>c.id===d.capital_entry_id);if(!c)throw Error('Choisir une mise de fonds');const dzd=amount(d.dzd),cad=amount(d.cad);if(BigInt(dzd)<=0n||BigInt(cad)<=0n||BigInt(dzd)>BigInt(c.remaining_dzd_minor))throw Error('Montants invalides ou supérieurs à l’apport restant');return request('fx',{capital_entry_id:c.id,wallet_id:c.wallet_id,party_id:c.party_id,destination_wallet_id:d.destination_wallet_id,purpose:'capital',cad_minor:cad,dzd_minor:dzd},k);}):'<p class="muted">'+esc(t('Un apport DZD confirmé non converti et une caisse CAD sont nécessaires.'))+'</p>'));
 const rateText=v=>v==null?'—':Number(v).toLocaleString(S.lang==='ar'?'ar-DZ':'fr-CA',{maximumFractionDigits:6})+' DA/CAD';
 html+=section('Taux des mises de fonds','<div class="lot-money-grid"><div class="lot-money-prime"><span>'+esc(t('Taux moyen de valorisation'))+'</span><strong>'+esc(valuation.rate==null?t('Non calculable'):rateText(valuation.rate))+'</strong></div><div><span>'+esc(t('Taux à compléter'))+'</span><strong>'+esc(valuation.missing??'—')+'</strong></div></div>'+(valuation.missing?'<p class="lot-warning">'+esc(t('Le taux est incomplet : renseigne les mises de fonds manquantes.'))+'</p>':'')+'<p class="muted">'+esc(t('Tous les propriétaires doivent confirmer. Les soldes et les résultats clôturés restent inchangés.'))+'</p>'+capitalRows.map(c=>'<details class="lot-management"'+(c.rate==null?' open':'')+'><summary>'+esc(partner.parties.find(p=>p.id===c.party_id)?.name||'—')+' · '+esc(fmt(c.amount_minor,c.currency))+'</summary><div class="section"><div class="lot-line"><span>'+esc(t('Taux initial CAD → DZD'))+'</span><strong>'+esc(c.rate==null?t('Non enregistré'):rateText(c.rate))+'</strong></div><p class="muted">'+esc(c.effective_date||date(c.created_at))+'</p>'+(c.currency==='DZD'?'<div class="lot-line"><span>'+esc(t('Apport non converti'))+'</span><strong>'+esc(fmt(c.remaining_dzd_minor,'DZD'))+'</strong></div><div class="lot-line"><span>'+esc(t('CAD réellement reçus'))+'</span><strong>'+esc(fmt(c.converted_cad_minor,'CAD'))+'</strong></div><div class="lot-line"><span>'+esc(t('Taux réel moyen'))+'</span><strong>'+esc(rateText(c.actual_rate))+'</strong></div>':'')+form(c.rate==null?'Renseigner le taux':'Corriger le taux',field('initial_rate','Taux initial CAD → DZD','text',c.rate||'',true,'inputmode="decimal"')+field('effective_date','Date du taux','date',c.effective_date||String(c.created_at).slice(0,10),true,'max="'+localDate()+'"')+'<label class="full">'+esc(t('Contre-valeur indicative'))+'<output class="capital-preview" data-capital-preview data-amount="'+esc(c.amount_minor)+'" data-currency="'+esc(c.currency)+'">—</output></label>'+note('reason','Motif',true),(d,k)=>request('capital_rate_correct',{cash_entry_id:c.id,expected_revision:c.revision||null,initial_rate:capitalFxRate(d.initial_rate),effective_date:d.effective_date,reason:d.reason},k))+'</div></details>').join('')+(valuation.count>capitalRows.length?'<p class="muted">'+esc(t('Page chargée uniquement'))+'</p>':''));
 const purposeLabels={recover_cost:'Récupération coût',capital:'Capital',profit:'Bénéfices',other:'Autre'};
 html+=section('Historique de change','<div class="grid">'+metric('Taux moyen historique (récupération)',rateText(fxHistory.historical_recovery_rate))+metric('Taux moyen de la réserve actuelle',rateText(fxHistory.current_recovery_rate))+metric('Réserve CAD',fmt(fxHistory.current_cad_minor,'CAD'))+'</div><p class="muted">Historique des transferts confirmés, sans modifier les résultats clôturés. La moyenne historique porte uniquement sur les transferts de récupération.</p>'+table(['Date','Destination','Montant CAD','Montant DZD','Taux réel'],fxRows.map(x=>[esc(x.applied_at?date(x.applied_at):'—'),esc(purposeLabels[x.purpose]||x.purpose),fmt(x.cad_minor,'CAD'),fmt(x.dzd_minor,'DZD'),esc(rateText(x.rate))]))+pager('fx.history',fxRows));
  const finance=await list('finance.details');
 const partyName=id=>partner.parties.find(x=>x.id===id)?.name||id;
 html+=section('Apport marchandises',form('Demander confirmation',selectMarkup('inventory_id','Produit',options(inv))+selectMarkup('party_id','Entreprise',partnerParties(),S.e),(d,k)=>request('goods_capital',d,k))+table(['Entreprise','Montant'],finance.goods.map(x=>[esc(partyName(x.party_id)),fmt(x.amount_minor,x.currency)])));
 html+=section('Dettes fournisseurs',form('Demander confirmation',selectMarkup('inventory_id','Produit',options(inv))+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+field('supplier','Fournisseur')+field('due_date','Échéance','date','',false),(d,k)=>request('supplier_credit',d,k))+table(['Fournisseur','Dette','Échéance'],finance.debts.map(x=>[esc(x.supplier),fmt(BigInt(x.total_minor)-BigInt(x.paid_minor)-BigInt(x.written_off_minor||0),x.currency),esc(x.due_date||'—')]))+form('Demander remboursement',selectMarkup('debt_id','Dette',finance.debts.filter(x=>BigInt(x.total_minor)>BigInt(x.paid_minor)).map(x=>option(x.id,x.supplier+' · '+fmt(BigInt(x.total_minor)-BigInt(x.paid_minor)-BigInt(x.written_off_minor||0),x.currency))))+autoCash131(ws,{party:true})+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+coin('amount','Montant'),(d,k)=>request('supplier_payment',{...d,amount_minor:amount(d.amount)},k)));
 html+=section('Retraits différés',form('Demander confirmation',selectMarkup('withdrawal_kind','Nature',[option('withdraw_capital','Capital'),option('withdraw_profit','Bénéfices')])+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+autoCash131(ws,{party:true})+coin('amount','Montant'),(d,k)=>request('defer_withdrawal',{...d,amount_minor:amount(d.amount)},k))+table(['Entreprise','Montant','Statut',''],finance.deferred.map(x=>[esc(partyName(x.party_id)),fmt(x.amount_minor,x.currency),status(x.status),x.status==='pending'?btn('Payer',()=>request('deferred_pay',{deferred_id:x.id,wallet_id:x.wallet_id,party_id:x.party_id},crypto.randomUUID()))+' '+btn('Annuler',()=>request('deferred_cancel',{deferred_id:x.id,wallet_id:x.wallet_id,party_id:x.party_id},crypto.randomUUID())):'—'])));
 html+=section('Réinvestir bénéfices',form('Demander confirmation',selectMarkup('party_id','Entreprise',partnerParties(),S.e)+autoCash131(ws,{party:true,currency:'DZD'})+coin('amount','Montant'),(d,k)=>request('reinvest_profit',{...d,amount_minor:amount(d.amount)},k))+table(['Entreprise','Montant'],finance.reinvestments.map(x=>[esc(partyName(x.party_id)),fmt(x.amount_minor,'DZD')])));
 html+=section('Dépense générale',form('Demander confirmation',autoCash131(ws,{party:true,currency:'DZD'})+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+coin('amount','Montant')+note('note','Motif',true),(d,k)=>request('general_expense',{...d,amount_minor:amount(d.amount)},k)));
 const liq=await list('finance.liquidation'),snap=liq.current||{wallets:[],rights:[]};
 const shown=liq.settled?.snapshot||snap;
 html+=section('Liquidation finale',table(['Entreprise','Devise','Capital','Bénéfices / pertes'],(shown.rights||[]).map(x=>[esc(partyName(x.party_id)),esc(x.currency),fmt(x.capital_minor,x.currency),fmt(x.profit_minor,x.currency)]))+table(['Caisse','Devise','Solde'],(shown.wallets||[]).map(x=>[esc(x.name),esc(x.currency),fmt(x.balance,x.currency)]))+(liq.settled?'<p>Liquidation enregistrée.</p>'+table(['Versement','Montant'],liq.settled.payouts.map(x=>[esc(partyName(x.party_id)),fmt(x.amount_minor,shown.wallets.find(w=>w.id===x.wallet_id)?.currency)])):'<p class="muted">Après clôture des lots et règlement des dettes, répartis exactement les soldes réels de toutes les caisses. Cet accord unanime règle définitivement les droits restants, y compris les pertes et le fonds de change.</p>'+form('Demander liquidation',(snap.wallets||[]).flatMap((w,i)=>partner.parties.map((x,j)=>coin('p'+i+'_'+j,w.name+' '+w.currency+' · '+x.name))).join('')+note('note','Motif',true)+'<label class="full inline-check"><input type="checkbox" name="accept" required> J’accepte le règlement définitif des droits et la répartition réelle des fonds.</label>',(d,k)=>{const payouts=[];(snap.wallets||[]).forEach((w,i)=>{let sum=0n;partner.parties.forEach((x,j)=>{let n=amount(d['p'+i+'_'+j]);sum+=BigInt(n);if(BigInt(n)>0n)payouts.push({wallet_id:w.id,party_id:x.id,amount_minor:n});});if(sum!==BigInt(w.balance))throw Error('Répartis exactement le solde de '+w.name);});return request('liquidation',{payouts,note:d.note,accept_final_settlement:d.accept==='on'},k)})));
 html+=section('Clôturer partenariat','<p>Uniquement une fois le stock, les dettes, les caisses et les droits de chacun réglés.</p>'+btn('Demander confirmation',()=>request('close_partnership',{},crypto.randomUUID())));
 html+=section('Dépense',form('Demander confirmation',autoCash131(ws,{party:true})+selectMarkup('party_id','Entreprise',partnerParties(),S.e)+selectMarkup('inventory_id','Produit',options(inv))+coin('amount','Montant')+note('note','Note',true),(d,k)=>request('expense',{...d,amount_minor:amount(d.amount)},k)));
 return html;
}
async function viewReports(){if(!owner()||!partner)return needPartner(); const month=S.reportMonth||new Date().toISOString().slice(0,7);
 const report=await list('reports.summary',{month});
 const rs=report.closed?.snapshot||report;
 const amountRows=[...new Set([...(rs.sales||[]).map(x=>x.currency),...(rs.paid||[]).map(x=>x.currency)])].map(cur=>{const billed=BigInt((rs.sales||[]).find(x=>x.currency===cur)?.billed_minor||0),paid=BigInt((rs.paid||[]).find(x=>x.currency===cur)?.paid_minor||0),max=billed>paid?billed:paid;return '<div class="report-bars"><strong>'+esc(cur)+'</strong>'+[['Facturé',billed],['Encaissé',paid]].map(([label,val])=>'<div class="report-bar-row"><span>'+esc(t(label))+'</span><div class="bar-track"><div style="width:'+Math.max(0,Math.min(100,Number(max>0n?val*100n/max:0n)))+'%"></div></div><strong>'+esc(fmt(val,cur))+'</strong></div>').join('')+'</div>';}).join('');
 moduleSummary=hub(tile('Lots clôturés',rs.closed_lots??0,'Lots')+tile('Bénéfices des lots',fmt(rs.lot_profit_minor,'DZD'),'Rapports',month)+tile('Dépenses générales',fmt(rs.general_expense_minor,'DZD'),'Caisses',month));
 return section('Rapport mensuel',form('Consulter',field('month','Mois','month',month),(d)=>{S.reportMonth=d.month;return null;})+(amountRows?'<div class="report-chart">'+amountRows+'</div>':'')+'<h3 class="report-heading">'+esc(t('Ventes facturées'))+'</h3>'+table(['Devise','Ventes','Montant facturé'],(rs.sales||[]).map(x=>[esc(x.currency),esc(x.sales_count),fmt(x.billed_minor,x.currency)]))+'<h3 class="report-heading">'+esc(t('Encaissements'))+'</h3>'+table(['Devise','Encaissements'],(rs.paid||[]).map(x=>[esc(x.currency),fmt(x.paid_minor,x.currency)]))+'<h3 class="report-heading">'+esc(t('Résultat par partie'))+'</h3>'+table(['Parties','Résultat net DZD'],(rs.party_results||[]).map(x=>[esc(partner.parties.find(p=>p.id===x.party_id)?.name||x.party_id),fmt(x.net_minor,'DZD')]))+'<h3 class="report-heading">'+esc(t('Flux de caisse'))+'</h3>'+table(['Devise','Opération','Montant'],(rs.cash||[]).map(x=>[esc(x.currency),esc(flowLabels[x.kind]||x.kind),fmt(x.amount_minor,x.currency)]))+(report.closed?'<p>Rapport clôturé et conservé.</p>':month<new Date().toISOString().slice(0,7)?btn('Clôturer le mois',()=>request('monthly_close',{month},crypto.randomUUID())):''));
}
async function viewApprovals(){
 if(!partner)return needPartner();let [rows,ws,iv,ls]=await Promise.all([list('approvals.inbox'),list('wallets'),list('inventory'),list('lots')]);const labels={capital_entry_id:'Mise de fonds d’origine',transfer_rate:'Taux réel DZD/CAD',initial_rate:'Nouveau taux',old_rate:'Ancien taux',effective_date:'Date du taux',currency:'Devise',reference:'Référence du lot',count:'Articles supprimés',wallet_id:'Caisse source',destination_wallet_id:'Caisse destination',party_id:'Entreprise',inventory_id:'Produit',lot_id:'Lot',amount_minor:'Montant',cad_minor:'Montant CAD',dzd_minor:'Montant DZD',purpose:'Destination du transfert',note:'Note',cost_kind:'Coût',payment_source:'Source',decision:'Incident',sale_id:'Ventes',supplier:'Fournisseur',due_date:'Échéance',debt_id:'Dette fournisseur',deferred_id:'Retrait différé',withdrawal_kind:'Nature du retrait',reservation_id:'Réservation',reason:'Motif',product_name:'Produit',imei:'IMEI',serial:'Numéro de série',old_imei:'Ancien IMEI',old_serial:'Ancienne série',new_imei:'Nouvel IMEI',new_serial:'Nouvelle série',refund_minor:'Montant remboursé',old_amount_minor:'Ancien prix',new_amount_minor:'Nouveau prix',base_paid_minor:'Encaissé avant correction',version:'Version',schedule:'Échéancier',loss_shares:'Répartition exceptionnelle des pertes',payouts:'Versements de liquidation',snapshot:'État financier à confirmer',accept_final_settlement:'Règlement définitif accepté',month:'Mois'};function approvalPayload(r){return table(['Opération','Résultat'],Object.entries(r.payload).filter(([k])=>labels[k]).map(([k,v])=>[esc(t(labels[k])),esc(['schedule','loss_shares','payouts','snapshot'].includes(k)?JSON.stringify(v):k.endsWith('_minor')&&r.operation==='correct_sale'?fmt(v,'')+' (devise de vente)':k.endsWith('_minor')?fmt(v,k==='cad_minor'?'CAD':k==='dzd_minor'?'DZD':(r.payload.currency||ws.find(w=>w.id===r.payload.wallet_id)?.currency)):k.includes('wallet_id')?ws.find(w=>w.id===v)?.name||v:k==='party_id'?partner.parties.find(x=>x.id===v)?.name||v:k==='inventory_id'?iv.find(x=>x.id===v)?.name||v:k==='lot_id'?ls.find(x=>x.id===v)?.reference||v:v)]));}const card=r=>section(t(flowLabels[r.operation]||r.operation),'<div class="toolbar">'+status(r.status)+'<span class="muted">'+esc(date(r.created_at))+'</span></div>'+approvalPayload(r)+table(['Parties','Statut','Motif'],r.votes.map(v=>[esc(partner.parties.find(p=>p.id===v.enterprise_id)?.name||v.enterprise_id),v.approved?status('applied'):status('rejected'),esc(v.reason)]))+(r.status==='pending'&&!r.votes.some(v=>v.enterprise_id===S.e||v.signed_by_me)?'<div class="actions">'+btn('Approuver',async()=>{if(r.operation==='delete_lot'&&!confirm(t('Confirmer la suppression définitive ?')+'\n'+(r.payload.reference||'')+' · '+(r.payload.count??0)+' '+t('Produit')))return null;const result=await mutations('approval.vote',{partnership_id:S.p,enterprise_id:S.e,id:r.id,approved:true},crypto.randomUUID());if(r.operation==='delete_lot'&&result?.status==='applied'){if(S.lot===r.payload.lot_id)S.lot='';for(const cart of S.purchaseCarts.values())if(cart.lot===r.payload.lot_id)cart.lot='';}return result;})+'</div>'+form('Refuser',field('reason','Motif'),(d,k)=>mutations('approval.vote',{partnership_id:S.p,enterprise_id:S.e,id:r.id,approved:false,reason:d.reason},k)):''));const pending=rows.filter(r=>r.status==='pending'),past=rows.filter(r=>r.status!=='pending'),mine=pending.filter(r=>!r.votes.some(v=>v.enterprise_id===S.e||v.signed_by_me)),waiting=pending.filter(r=>r.votes.some(v=>v.enterprise_id===S.e||v.signed_by_me));const count=(label,n)=>'<div><strong>'+esc(n)+'</strong><span>'+esc(t(label))+'</span></div>';const group=(label,items,empty)=>'<h3>'+esc(t(label))+' ('+items.length+')</h3>'+(items.length?items.map(card).join(''):'<p class="muted">'+esc(t(empty))+'</p>');return '<div class="partner-capital-hero"><small>'+esc(t('Centre de validations'))+'</small><div class="lot-v3-counts">'+count('À confirmer par vous',mine.length)+count('En attente des autres',waiting.length)+count('Historique',past.length)+'</div></div>'+group('À confirmer par vous',mine,'Aucune demande à confirmer.')+group('En attente des autres',waiting,'Aucune demande en attente.')+(past.length?details('Historique récent ('+past.length+')',past.map(card).join('')):'');
}
async function viewAudit(){if(!owner())return emptyScope();let rows=await list('audit',{before:cursor('audit')});return pageTable('Historique',['Date','Opération','Résultat'],rows.map(r=>[esc(date(r.created_at)),esc(r.operation),'<details class="payload-detail"><summary>'+esc(t('Afficher le détail'))+'</summary><pre>'+esc(JSON.stringify(r.new_value,null,2))+'</pre></details>']),pager('audit',rows));}
async function viewSettings(){
 let inv=await read('invitations'),pref=await read('notifications.get'),profile=await read('account.profile');S.profile=profile;
 const p=normalizePreferences(profile.preferences);
 const account=section('Compte','<p>'+esc(profile.email||'')+'</p>'+form('Enregistrer le profil',field('first_name','Prénom','text',profile.first_name||'',false)+field('last_name','Nom','text',profile.last_name||'',false)+selectMarkup('language','Langue',[option('fr','Français'),option('ar','العربية')],p.language)+selectMarkup('theme','Thème',[option('auto','Automatique'),option('light','Clair'),option('dark','Sombre')],p.theme)+selectMarkup('density','Densité',[option('normal','Normal'),option('compact','Compact'),option('comfort','Confort')],p.density)+selectMarkup('space_preference','Espace',[option('last','Dernier espace'),option('choose','Choisir')],p.space_preference)+'<label class="full inline-check"><input type="checkbox" name="reduced_motion" '+(p.reduced_motion?'checked':'')+'> Réduire les animations</label>',async(d,k)=>{const prefs=normalizePreferences({...d,reduced_motion:d.reduced_motion==='on'});const r=await mutations('account.profile.set',{first_name:d.first_name||'',last_name:d.last_name||'',preferences:prefs},k);if(r){S.preferences=prefs;S.lang=prefs.language;lang(false);}return r;}));
 return account+(S.home.enterprises.some(e=>e.role==='owner')?section('Intégrations','<p>Configurer la clé API et le service de reconnaissance IMEI.</p>'+imeiSettingsButton()):'')+pageTable('Invitations reçues',['Entreprise','Partenariat','Date'],inv.map(x=>[esc(x.from_enterprise),esc(x.partnership),esc(date(x.expires_at))]))+section('Code de migration ou invitation','<p>Saisis le code transmis par le propriétaire. Pour une invitation partenaire, sélectionne ton entreprise ou crée-la avec le code ci-dessous.</p>'+form('Accepter',field('code','Code')+selectMarkup('enterprise_id','Entreprise',[option('','—'),...scopeOptions(S.home.enterprises.filter(x=>x.role==='owner'))],S.e,false),(d,k)=>mutations('invite.accept',{enterprise_id:d.enterprise_id||null,code:d.code.trim()},k)))+(!profile.owner_allowed?section('Créer une entreprise pour le partenariat',form('Créer',field('name','Nom')+field('invitation_code','Code'),async(d,k)=>{const r=await mutations('enterprise.create',{name:d.name,invitation_code:d.invitation_code.trim()},k);if(r?.id){S.e=r.id;S.p='';S.s='';}return r;})):'')+section('Réglages','<p>Les brouillons de réception et déplacement sont chiffrés sur cet appareil après connexion. Une nouvelle connexion en ligne est requise après fermeture. Les opérations financières exigent une connexion.</p>')+section('Préférences de rappels',form('Enregistrer',Object.entries({show_reminders:'Rappels dans l’application',show_approvals:'Confirmations',show_customers:'Échéances clients',show_suppliers:'Échéances fournisseurs'}).map(([k,label])=>'<label class="full inline-check"><input type="checkbox" name="'+k+'" '+(pref[k]?'checked':'')+'> '+esc(label)+'</label>').join(''),(d,k)=>mutations('notifications.set',Object.fromEntries(['show_reminders','show_approvals','show_customers','show_suppliers'].map(key=>[key,d[key]==='on'])),k)));
}
const views={'Accueil':viewHome,'Entreprises':viewEnterprises,'Partenariats':viewPartners,'Lots':viewLots,'Stock':()=>viewStock('stock'),'Achats':()=>viewStock('purchase'),'Rapports':viewReports,'Outils':viewTools,'Ventes':viewSales,'Caisses':viewWallets,'Confirmations':viewApprovals,'Historique':viewAudit,'Réglages':viewSettings};

const SECTION_GROUPS={
 'Stock':[['Stocks',['Recherche stock','Stock']],['Mouvements',['Magasin','Transfert entre partenariats']],['Incidents',['Incident','Perte','Perte exceptionnelle','Réparation']],['Préférences',['Stock minimum']]],
 'Achats':[['Historique',['Entrées en stock','Historique achats']],['Achat par lot',['Achat par lot']],['Achat unitaire',['Ajouter un produit']],['Catalogue',['Catalogue']],['Factures',['Importer facture fournisseur']],['Fournisseurs',['Retour fournisseur','Remplacement fournisseur','Historique fournisseur']]],
 'Ventes':[['Liste',['Ventes']],['Nouvelle vente',['Panier de vente']],['Vente unitaire',['Vendre']],['Clients et paiements',['Client','Paiement','Échéancier','Créance irrécouvrable']],['Réservations et reprises',['Réservation','Acomptes','Reprise — stock privé']],['Corrections',['Correction de vente','Annulation']]],
 'Lots':[['Suivi',['*']],['Nouveau lot',['Lot']]],
 'Caisses':[['Mises de fonds',['Mises de fonds','Enregistrer une mise de fonds','Taux des mises de fonds']],['Comptes',['Caisses','Caisse']],['Capital et bénéfices',['Apport','Opération','Apport marchandises','Retraits différés','Réinvestir bénéfices']],['Change',['Transférer une mise de fonds DZD vers CAD','Transfert CAD/DZD','Historique de change']],['Dépenses et dettes',['Dettes fournisseurs','Dépense générale','Dépense']],['Clôtures',['Liquidation finale','Clôturer partenariat']]],
 'Partenariats':[['Vue d’ensemble',['Partenariat']],['Mes partenariats',['Partenariats','Changer de partenariat']],['Mises de fonds',['Mises de fonds']],['Contrats',['Contrat actif','Contrat à confirmer','Contrats']],['Confirmations',['Confirmations du partenariat']],['Invitations',['Inviter un partenaire','Invitations envoyées']],['Historique',['Historique des contrats']],['Nouveau partenariat',['Créer']]],
 'Entreprises':[['Magasin',['Magasin']],['Équipe et droits',['Inviter','Invitations envoyées','Équipe','Modifier les permissions']],['Entreprise',['Créer','Accès propriétaire']]],
 'Réglages':[['Profil',['Compte']],['Intégrations',['Intégrations']],['Invitations',['Invitations reçues','Code de migration ou invitation','Créer une entreprise pour le partenariat']],['Préférences',['Réglages','Préférences de rappels']]]
};
const tabState=new Map();
function setupSectionTabs(){
 const specs=SECTION_GROUPS[S.page];if(!specs)return;
 const main=$('main'),sections=[...main.querySelectorAll(':scope > .section')];if(!sections.length)return;
 const groups=specs.map(([label,keys])=>({label,keys,items:[]}));
 const other={label:'Autres',items:[]};for(const sec of sections){const k=sec.dataset.sectionKey;let g=groups.find(g=>g.keys.some(x=>x!=='*'&&(x.endsWith(' *')?k.startsWith(x.slice(0,-1)):x===k)));g=g||groups.find(g=>g.keys.includes('*'))||other;g.items.push(sec);}
 const active=[...groups,other].filter(g=>g.items.length);if(active.length<2)return;
 // Primary useful content first; within each group retain original relative order
 // except catalogue after new purchase form.

 const bar=document.createElement('div');bar.className='section-tabs';bar.setAttribute('role','group');bar.setAttribute('aria-label',t('Sous-sections'));
 const selected=tabState.get(S.page);let current=selected==='all'||active.some(g=>g.label===selected)?selected:active[0].label;
 const opts=[...active.map(g=>({id:g.label,label:g.label})),{id:'all',label:'Vue complète'}];if(S.page==='Partenariats'&&partner){bar.classList.add('partner-tabs');const names={'Vue d’ensemble':'Aperçu','Mises de fonds':'Finances','Confirmations':'Validations','Contrats':'Contrat'};for(const o of opts)o.label=names[o.id]||o.label;const order=['Vue d’ensemble','Mises de fonds','Confirmations','Contrats'];opts.sort((a,b)=>(order.includes(a.id)?order.indexOf(a.id):99)-(order.includes(b.id)?order.indexOf(b.id):99));}
 const set=(key,scroll=false)=>{current=key;tabState.set(S.page,key);for(const g of active)for(const sec of g.items)sec.hidden=key!=='all'&&key!==g.label;
  bar.querySelectorAll('button').forEach(b=>{b.classList.toggle('selected',b.dataset.sectionTab===key);b.setAttribute('aria-pressed',String(b.dataset.sectionTab===key));});
  if(scroll){const b=[...bar.children].find(b=>b.dataset.sectionTab===key);b?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});}};
 (main.querySelector(':scope > .module-overview')||main.querySelector('.page-header')).after(bar);
 // Move as a group for visual order, preserving existing nodes and handlers.
 for(const g of active)for(const sec of g.items)main.append(sec);
 for(const o of opts){const b=document.createElement('button');b.type='button';b.className='secondary';b.dataset.sectionTab=o.id;b.textContent=t(o.label);b.onclick=()=>set(o.id,true);bar.append(b);}
 if(S.page==='Partenariats'&&partner){const lotsButton=document.createElement('button');lotsButton.type='button';lotsButton.className='secondary';lotsButton.textContent=t('Lots');lotsButton.onclick=()=>goPage('Lots');bar.insertBefore(lotsButton,bar.children[2]||null);main.querySelector(':scope > .module-overview')?.classList.add('partner-compact-overview');}
 set(current);
}
function inlineError(el,message){let n=el.querySelector('.form-error');if(!n){n=document.createElement('p');n.className='form-error full';n.setAttribute('role','alert');el.append(n);}n.textContent=message;}

let renderBusy=false,renderAgain=false;
async function render(){if(renderBusy){renderAgain=true;return;}renderBusy=true;const main=$('main');main.inert=true;main.setAttribute('aria-busy','true');try{do{renderAgain=false;await renderOnce();}while(renderAgain);}finally{renderBusy=false;main.inert=false;main.setAttribute('aria-busy','false');}}
async function renderOnce(){
 if(!S.session)return;const generation=++S.renderId;forms=[];buttons=[];fseq=0;moduleSummary='';
 try{
  if(navigator.onLine&&['Accueil','Confirmations'].includes(S.page))await refreshHome();
  if(!workspaceActive()){
  [stores,partner]=await Promise.all([S.e?read('stores',{enterprise_id:S.e}):Promise.resolve([]),S.p&&owner()?read(S.page==='Partenariats'?'partnership.center':'partnership',S.page==='Partenariats'?{partnership_id:S.p,enterprise_id:S.e}:{partnership_id:S.p}):Promise.resolve(null)]);if(!stores.some(s=>s.id===S.s))S.s=owner()&&S.noStore?'':stores[0]?.id||'';if(S.s)S.noStore=false;
  if(partner&&!partner.parties.some(p=>p.id===S.e)){S.p='';partner=null;S.lot='';S.device='';S.stockSearch='';}

  }else{stores=[];partner=null;}
  if(generation!==S.renderId)return;
  scope();rememberScope();if(!pageAllowed(S.page))S.page='Accueil';navigation();renderDrafts();
  const content=workspaceActive()?await viewWorkspace():await views[S.page]();if(generation!==S.renderId)return;
  $('main').innerHTML='<div class="toolbar page-header"><div class="page-heading"><span class="page-icon">'+uiIcon(S.page)+'</span><h1>'+esc(t(S.page))+'</h1></div><div class="page-actions"><button id="favorite-current" type="button" class="secondary" aria-label="Favoris">☆</button><button type="button" class="secondary exchange-trigger" aria-label="Calculatrice de change" title="Calculatrice de change"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M8 6h8M8 10h2m4 0h2M8 14h2m4 0h2M8 18h2m4 0h2"/></svg></button><button type="button" class="secondary market-trigger" aria-label="Marché parallèle" title="Marché parallèle">↗<span class="market-dot" hidden></span></button>'+btn('Actualiser',()=>{S.data.clear();})+'</div></div>'+(['Accueil','Confirmations'].includes(S.page)?globalApprovals():S.home?.pending_confirmations?.length?'<div class="attention-card"><span class="attention-icon">'+uiIcon('Confirmations')+'</span><div><strong>'+esc(t('Confirmations à effectuer'))+'</strong></div>'+pageAction('Ouvrir','Confirmations')+'</div>':'')+moduleSummary+content;
  const refresh=$('main').querySelector('.page-actions button:last-child');if(refresh){refresh.innerHTML=uiIcon('Actualiser')+'<span>'+esc(t('Actualiser'))+'</span>';refresh.setAttribute('aria-label',t('Actualiser'));}
  if(workspaceActive())bindWorkspace();else if(!(S.page==='Lots'&&owner()))setupSectionTabs();
  if(S.page==='Lots')bindReceipts127();
  if(S.page==='Lots'&&S.lotScrollTop){S.lotScrollTop=false;requestAnimationFrame(()=>window.scrollTo(0,0));}
  if(S.page==='Ventes')bindSaleCart();
  if(S.page==='Achats'){bindPurchaseCart();bindCountry125();}
  if(['Stock','Lots','Achats','Accueil'].includes(S.page)){$('main').querySelector('.page-actions')?.parentElement?.insertAdjacentHTML('afterend','<button type="button" class="secondary journey97-launch" data-shipment="">'+uiIcon('Lots')+' '+(S.lang==='ar'?'الشحنات':'Expéditions')+'</button>');for(const b of $('main').querySelectorAll('[data-shipment]'))b.onclick=()=>shipping97(null,b.dataset.shipment);}
  bindAutoCash131();if(S.page==='Caisses')bindCapitalFx();
  $('main').querySelectorAll('[data-module-tab]').forEach(b=>{const tab=[...$('main').querySelectorAll('[data-section-tab]')].find(x=>x.dataset.sectionTab===b.dataset.moduleTab);if(!tab){b.hidden=true;return;}b.onclick=()=>{tab.click();tab.focus();};});
  $('main').querySelectorAll('[data-lot-open]').forEach(b=>b.onclick=()=>{S.lot=b.dataset.lotOpen;tabState.set('Lots','Suivi');goPage('Lots');});
  if($('favorite-current')){$('favorite-current').onclick=toggleFavorite;updateFavoriteButton();}
  $('main').querySelectorAll('[data-copy-invite]').forEach(b=>b.onclick=async()=>{try{await navigator.clipboard.writeText(b.dataset.copyInvite);notify(t('Code copié'));}catch{const input=b.parentElement.querySelector('input');input.focus();input.select();notify('Code sélectionné. Copie-le manuellement.');}});
  $('main').querySelectorAll('[data-create-partner]').forEach(b=>b.onclick=()=>{const tab=$('main').querySelector('[data-section-tab="Nouveau partenariat"]');if(tab)tab.click();$('main').querySelector('section[data-section-key="Créer"]')?.scrollIntoView({block:'start'});});
  $('main').querySelectorAll('[data-quick-page]').forEach(b=>b.onclick=()=>{if(b.textContent.trim()===t('Enregistrer une vente'))tabState.set('Ventes','Nouvelle vente');if(b.dataset.quickPage==='Achats'&&b.textContent.trim()===t('Achat unitaire')){S.catalogChoice=null;tabState.set('Achats','Achat unitaire');}if(b.textContent.trim()===t('Achat par lot')||b.textContent.trim()===t('Acheter'))tabState.set('Achats','Achat par lot');goPage(b.dataset.quickPage);});
  $('main').querySelectorAll('[data-widget]').forEach(b=>b.onchange=()=>{setLayout(b.dataset.widget,b.checked);render();});
  $('main').querySelectorAll('[data-enterprise-open]').forEach(b=>b.onclick=()=>{S.e=b.dataset.enterpriseOpen;S.p='';S.s='';S.lot='';S.device='';S.stockSearch='';S.stockFilter='';S.stockDestination='';S.stockCategory='';goPage('Stock');});
  $('main').querySelectorAll('[data-approval-open]').forEach(b=>b.onclick=()=>{S.e=b.dataset.actingEnterprise;S.p=b.dataset.approvalOpen;S.s='';S.lot='';S.device='';S.stockSearch='';S.stockFilter='';S.stockDestination='';S.stockCategory='';goPage('Confirmations');});
  $('main').querySelectorAll('[data-partner-open]').forEach(b=>b.onclick=()=>{if(b.dataset.actingEnterprise){S.e=b.dataset.actingEnterprise;S.s='';}S.p=b.dataset.partnerOpen;tabState.set('Partenariats','Vue d’ensemble');S.lot='';S.device='';S.stockSearch='';S.stockFilter='';S.stockDestination='';S.stockCategory='';goPage('Partenariats');});
  $('main').querySelectorAll('output[data-deposit]').forEach(bindSalePreview);
  bindCommerce();
  document.querySelectorAll('.device-window .device-imei-actions').forEach(group=>{
   const icons=['<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>','<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><rect x="3" y="15" width="6" height="6" rx="1"/><path d="M15 15h3v3h3v3h-6v-3M21 12v3M12 21v-6"/>','<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>'];
   group.querySelectorAll('button').forEach((button,index)=>{if(!icons[index])return;const label=button.textContent.trim();button.setAttribute('aria-label',label);button.title=label;button.innerHTML='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[index]+'</svg>';});
  });
  if($('device-close')){
 const win=$('device-window');
 const closeDevice=()=>{S.device='';if(win?.open)win.close();if(S.workspaceReturn){S.workspaceMode=S.workspaceReturn.mode;S.workspaceFilters=S.workspaceReturn.filters;S.workspaceReturn=null;}render();};
 $('device-close').onclick=closeDevice;
 if(win){win.addEventListener('cancel',e=>{e.preventDefault();closeDevice();});if(!win.open)win.showModal();}
 }
  if($('stock-filter'))$('stock-filter').onchange=e=>{S.stockFilter=e.target.value;stockResetPage();render();};
  if(S.page==='Stock'){document.querySelectorAll('[data-stock-status]').forEach(b=>b.onclick=()=>{S.stockFilter=b.dataset.stockStatus;stockResetPage();tabState.set('Stock','Stocks');render();});document.querySelectorAll('[data-stock-location]').forEach(b=>b.onclick=()=>{S.stockDestination=b.dataset.stockLocation;if(S.stockDestination==='transit')S.stockFilter='transit';else if(stockStatus()==='transit')S.stockFilter='';stockResetPage();render();});if($('stock-store'))$('stock-store').onchange=e=>{S.stockStore=e.target.value;stockResetPage();render();};bindStockInventory();}
  if($('stock-destination'))$('stock-destination').onchange=e=>{S.stockDestination=e.target.value;S.pages.delete(pageKey('inventory'));render();};
  if($('stock-category'))$('stock-category').onchange=e=>{S.stockCategory=e.target.value.trim();stockResetPage();render();};
  if($('stock-group'))$('stock-group').onclick=()=>{S.stockGrouped=S.stockGrouped===false;render();};
  if($('imei-tool'))$('imei-tool').onsubmit=e=>{e.preventDefault();const v=$('imei-input').value.trim();let sum=0;for(let i=0;i<v.length;i++){let n=Number(v[i])*(i%2?2:1);sum+=n>9?n-9:n;}$('imei-result').textContent=/^\d{15}$/.test(v)&&sum%10===0?'Format IMEI valide (Luhn).':'Format IMEI invalide.';};
  if($('fx-tool'))$('fx-tool').onsubmit=e=>{e.preventDefault();const v=Number($('fx-cad').value)*Number($('fx-rate').value);$('fx-result').textContent=Number.isFinite(v)?new Intl.NumberFormat(S.lang==='ar'?'ar-DZ':'fr-CA',{maximumFractionDigits:2}).format(v)+' DZD':'Montant invalide';};
  for(const f of forms){const el=$(f.id);if(!el)continue;const review=el.querySelector('#invoice-review');if(review){const raw=review.querySelector('[name=lines]');review.addEventListener('input',ev=>{const input=ev.target;const check=el.querySelector('[name=verified]');if(check)check.checked=false;if(input===raw){review.querySelectorAll('[data-invoice-row]').forEach(x=>x.disabled=true);return;}if(!input.matches('[data-invoice-row]'))return;const rows=raw.value.split('\n');const cols=rows[Number(input.dataset.invoiceRow)].split(';');cols[Number(input.dataset.invoiceCol)]=input.value.replace(/[;\r\n]/g,' ');rows[Number(input.dataset.invoiceRow)]=cols.join(';');raw.value=rows.join('\n');});}let lastKey=null,lastData=null;el.onsubmit=async ev=>{ev.preventDefault();const fd=new FormData(el),data=Object.fromEntries(fd);for(const key of Object.keys(data))if(key.startsWith('cash_currency_'))delete data[key];const json=JSON.stringify(data);if(json!==lastData){lastKey=crypto.randomUUID();lastData=json;}const b=el.querySelector('button[type=submit]');el.querySelector('.form-error')?.remove();b.disabled=true;b.setAttribute('aria-busy','true');try{if([...el.querySelectorAll('[data-cash-id]')].some(x=>!x.value))throw Error(t('Aucune caisse compatible.'));const r=await f.handler(data,lastKey,fd);if(r){notify(r.code?t('Code généré'):r.status?'Statut : '+(statusMap[r.status]||r.status):'Enregistré.');lastKey=null;lastData=null;}if(navigator.onLine&&!el.querySelector('#invoice-diagnostic')){await refreshHome();await render();}}catch(e){inlineError(el,e.message);notify(e.message,true);}finally{b.disabled=false;b.removeAttribute('aria-busy');}};}
  for(const b of buttons){const el=$(b.id);if(!el)continue;el.onclick=async()=>{el.disabled=true;try{const r=await b.handler();if(b.localOnly)return;if(r&&typeof r==='object')notify(r.status?'Statut : '+(statusMap[r.status]||r.status):'Enregistré.');if(navigator.onLine){S.data.clear();await refreshHome();}await render();}catch(e){notify(e.message,true);}finally{el.disabled=false;}};}
 }catch(err){if(generation===S.renderId)$('main').innerHTML='<h1>'+esc(t(S.page))+'</h1><div class="section"><p>'+esc(err.message)+'</p><button id="retry">'+esc(t('Actualiser'))+'</button></div>';if($('retry'))$('retry').onclick=render;}
}
function lang(rerender=true){S.preferences=normalizePreferences({...S.preferences,language:S.lang});applyPreferences(S.preferences);$('language').textContent=S.lang==='ar'?'Français':'العربية';$('environment').textContent='V2.3';$('login-tagline').innerHTML=S.lang==='ar'?'تجارتك.<span>تحت السيطرة.</span>':'Votre commerce.<span>Sous contrôle.</span>';document.querySelector('.login-subtitle').textContent=S.lang==='ar'?'المخزون والمبيعات والشراكات.':'Stock, ventes et partenariats.';$('scope-title').textContent=t('Espace de travail');$('nav-search-label').textContent=t('Rechercher un menu');$('nav-search').placeholder=t('Rechercher');$('login-title').textContent=t('Connexion');$('signin').textContent=t('Se connecter');$('signup').textContent=S.lang==='ar'?'إنشاء حساب':'Créer un compte';$('logout').textContent=t('Déconnexion');$('global-scan').innerHTML=uiIcon('Scanner')+'<span>'+esc(t('Scanner'))+'</span>';$('global-scan').setAttribute('aria-label',t('Scanner'));$('email-label').firstChild.textContent=t('Courriel');$('password-label').textContent=t('Mot de passe');$('auth-form').elements.email.placeholder=S.lang==='ar'?'بريدك الإلكتروني':'Votre adresse courriel';$('auth-password').placeholder=S.lang==='ar'?'كلمة المرور':'Votre mot de passe';$('signup-prompt').textContent=S.lang==='ar'?'جديد على Stock Phone؟':'Nouveau sur Stock Phone ?';$('login-secure').textContent=S.lang==='ar'?'🔒 اتصال آمن':'🔒 Connexion sécurisée';$('password-toggle').textContent=$('auth-password').type==='password'?(S.lang==='ar'?'إظهار':'Afficher'):(S.lang==='ar'?'إخفاء':'Masquer');$('login-notice').textContent=S.lang==='ar'?'ادخل إلى مساحتك المهنية.':'Accédez à votre espace professionnel.';$('google-label').textContent=S.lang==='ar'?'المتابعة باستخدام Google':'Continuer avec Google';$('login-or').textContent=S.lang==='ar'?'أو بالبريد الإلكتروني':'ou par courriel';$('vault-title').textContent=S.lang==='ar'?'الحماية المحلية':'Protection locale';$('vault-description').textContent=S.lang==='ar'?'توجد عمليات مشفرة من الإصدار السابق على هذا الجهاز. أدخل عبارتها السرية لاستعادتها. لا تُرسل إلى الخادم.':'Des opérations de l’ancienne version restent chiffrées sur cet appareil. Saisis leur phrase secrète une dernière fois pour les récupérer. Elle n’est jamais envoyée au serveur.';$('vault-label').textContent=S.lang==='ar'?'عبارة سرية محلية':'Phrase secrète locale';$('vault-submit').textContent=S.lang==='ar'?'فتح العمليات':'Récupérer les anciennes opérations';connection();if(rerender&&S.session)render();}
$('language').onclick=()=>{S.lang=S.lang==='fr'?'ar':'fr';lang();};
$('password-toggle').onclick=()=>{const input=$('auth-password');input.type=input.type==='password'?'text':'password';$('password-toggle').setAttribute('aria-pressed',String(input.type==='text'));lang(false);};
globalThis.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change',()=>applyPreferences(S.preferences));
$('global-scan').onclick=()=>smartScan();
$('auth-form').onsubmit=async e=>{e.preventDefault();let d=Object.fromEntries(new FormData(e.target));$('signin').disabled=true;try{await auth(d.email,d.password);}catch(err){notify(err.message,true);}finally{$('signin').disabled=false;}};
$('signup').onclick=async()=>{let f=$('auth-form');if(!f.reportValidity())return;let d=Object.fromEntries(new FormData(f));if(d.password.length<15){notify('Pour un nouveau compte, utilise au moins 15 caractères.',true);return;}$('signup').disabled=true;try{await auth(d.email,d.password,true);}catch(e){notify(e.message,true);}finally{$('signup').disabled=false;}};
$('google-signin').onclick=async()=>{
 const b=$('google-signin');b.disabled=true;
 try{const settings=await fetchJson('/auth/v1/settings',null,null,'GET');if(!settings.external?.google){notify(S.lang==='ar'?'الاتصال عبر Google غير مفعل بعد.':'Connexion Google pas encore activée sur le serveur. Utilise le courriel en attendant.',true);return;}
 location.assign(await beginGoogle(URL_BASE,location,sessionStorage));}catch(e){notify(S.lang==='ar'?'تعذر بدء تسجيل الدخول عبر Google.':'Impossible de démarrer la connexion Google. Réessaie dans Safari.',true);}finally{b.disabled=false;}
};
$('vault-form').onsubmit=async e=>{e.preventDefault();const p=$('vault-password').value;const b=$('vault-submit');b.disabled=true;try{const existing=localStorage.getItem('stock-phone-v2-drafts:'+S.home.account_id+':salt');if(!existing&&p.length<15)throw Error('15 caractères minimum.');await unlockVault(p);notify('Anciennes opérations récupérées. Protection automatique activée.');}catch(err){notify('Phrase incorrecte ou récupération indisponible ; les anciennes opérations sont conservées.',true);}finally{b.disabled=false;}};
$('logout').onclick=async()=>{if(S.drafts.length&&!confirm(S.vault?'Les brouillons non synchronisés resteront chiffrés sur cet appareil. Continuer ?':'Les brouillons non synchronisés seront perdus. Continuer ?'))return;let session=S.session;S.session=null;saveSession(null);imeiAuto=null;imeiLookups.clear();S.vault=null;S.home=null;S.profile=null;S.preferences=normalizePreferences({language:S.lang});applyPreferences(S.preferences);S.invoiceText=S.invoiceLines='';S.catalogChoice=null;S.transferTarget='';S.e=S.p=S.s=S.lot='';S.page='Accueil';tabState.clear();S.device='';S.stockFilter='';S.stockDestination='';S.stockCategory='';S.stockGrouped=false;S.stockSearch='';S.data.clear();S.pages.clear();S.saleCarts.clear();S.purchaseCarts.clear();S.workspaceMode='global';S.workspaceFilters=null;S.workspaceData=null;S.workspaceCart=null;S.workspaceReturn=null;S.workspaceReceipt=null;S.cartInputs=null;S.drafts=[];S.renderId++;$('main').replaceChildren();$('scope').replaceChildren();$('shell').classList.add('hidden');$('logout').classList.add('hidden');$('global-scan').classList.add('hidden');$('login-layout').classList.remove('hidden');$('login').classList.remove('hidden');closeMenu();$('auth-form').reset();$('vault-form').reset();$('vault-panel').classList.add('hidden');if(navigator.onLine&&session)try{await fetchJson('/auth/v1/logout',{},session.access_token);}catch(e){notify('Session locale fermée ; révocation distante non confirmée.',true);}};
lang();
(async()=>{try{const pending=consumeGoogle(location,history,sessionStorage);if(!pending){let saved;try{saved=JSON.parse(localStorage.getItem(SESSION_KEY)||'null');}catch{}if(!saved?.refresh_token)return;$('signin').disabled=$('google-signin').disabled=$('signup').disabled=true;try{const restored=await fetchJson('/auth/v1/token?grant_type=refresh_token',{refresh_token:saved.refresh_token});await startSession(restored);}catch(e){if([400,401,403].includes(e.status))saveSession(null);notify('Session non restaurée. Vérifie ta connexion ou reconnecte-toi.',true);}return;}$('signin').disabled=$('google-signin').disabled=$('signup').disabled=true;const result=await fetchJson('/auth/v1/token?grant_type=pkce',pending);if(!result.access_token)throw Error('Session absente');await startSession(result);}catch(e){notify('Connexion Google non terminée. Relance-la depuis la même fenêtre Safari.',true);}finally{$('signin').disabled=$('google-signin').disabled=$('signup').disabled=false;}})();
if('serviceWorker' in navigator&&location.protocol.startsWith('http')){
 let updateRequested=false;
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(updateRequested)location.reload();});
 navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>{
  const showUpdate=()=>{if(!reg.waiting||!navigator.serviceWorker.controller||document.getElementById('app-update-banner'))return;
   const banner=document.createElement('div');banner.id='app-update-banner';banner.setAttribute('role','status');banner.style.cssText='position:fixed;top:auto;bottom:calc(84px + env(safe-area-inset-bottom));left:12px;right:12px;width:auto;height:auto;min-height:0;max-height:50vh;overflow:auto;max-width:440px;margin:0 auto;z-index:9999;background:#142c23;color:white;padding:14px;border-radius:16px;box-shadow:0 6px 24px #0004;display:block';
   const title=document.createElement('strong');title.textContent=S.lang==='ar'?'تحديث متاح':'Mise à jour disponible';
   const msg=document.createElement('p');msg.style.cssText='color:#d2e5d9;margin:8px 0 12px;font-size:14px';msg.textContent=S.lang==='ar'?'احفظ عملك قبل التحديث.':'Enregistre tes opérations avant de mettre à jour.';
   const apply=document.createElement('button');apply.type='button';apply.textContent=S.lang==='ar'?'تحديث الآن':'Mettre à jour maintenant';
   apply.onclick=()=>{if(!confirm(S.lang==='ar'?'هل حفظت عملك؟':'As-tu enregistré tes opérations ? Les formulaires et paniers non enregistrés seront perdus.'))return;if(!reg.waiting)return;updateRequested=true;apply.disabled=true;reg.waiting.postMessage({type:'SKIP_WAITING'});};
   const later=document.createElement('button');later.type='button';later.className='secondary';later.textContent=S.lang==='ar'?'لاحقاً':'Plus tard';later.onclick=()=>banner.remove();
   const actions=document.createElement('div');actions.style.cssText='display:flex;gap:8px;flex-wrap:wrap';apply.style.flex='2 1 150px';later.style.flex='1 1 80px';actions.append(apply,later);banner.append(title,msg,actions);document.body.append(banner);
  };
  const check=()=>{if(navigator.onLine)reg.update().then(showUpdate).catch(()=>{});};
  reg.addEventListener('updatefound',()=>{const w=reg.installing;w?.addEventListener('statechange',()=>{if(w.state==='installed')showUpdate();});});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});window.addEventListener('online',check);setInterval(()=>{if(!document.hidden)check();},300000);showUpdate();check();
 }).catch(console.warn);
}

;(()=>{
 let market=null, lastCheck=0;
 const codes=['CAD','EUR','USD'], key='stock-phone-forex-seen';
 const signature=m=>JSON.stringify(codes.map(c=>m.rates[c]));
 const seen=()=>{try{return localStorage.getItem(key)}catch{return null}};
 function paint(){document.querySelectorAll('.market-trigger').forEach(b=>{const alert=!!market&&signature(market)!==seen();b.style.color=alert?'#b45309':'';b.querySelector('.market-dot').hidden=!alert;});}
 async function check(force=false){if(!force&&Date.now()-lastCheck<21600000)return;lastCheck=Date.now();try{const res=await fetch('https://raw.githubusercontent.com/allaouaboucheneb04-lgtm/Stock-phone/main/v2/app/market-rates.json',{cache:'no-store'});if(!res.ok)throw Error('HTTP');const m=await res.json();if(m.source!=='Forex Algérie'||!/^\d{2}-\d{2}-\d{4} \d{2}:\d{2}$/.test(m.sourceDate)||!codes.every(c=>Array.isArray(m.rates?.[c])&&m.rates[c].length===2&&m.rates[c].every(x=>Number.isFinite(x)&&x>0)&&m.rates[c][0]<=m.rates[c][1]))throw Error('Invalid rates');market=m;try{localStorage.setItem('stock-phone-forex-cache',JSON.stringify(m))}catch{} }catch{}paint();}
 try{market=JSON.parse(localStorage.getItem('stock-phone-forex-cache')||'null')}catch{}
 document.addEventListener('click',async e=>{if(!e.target.closest('.market-trigger'))return;const d=document.createElement('dialog');d.className='exchange-calculator';const ar=S.lang==='ar',tr=(f,a)=>ar?a:f;d.innerHTML='<div class="exchange-head"><strong>'+tr('Marché parallèle — Algérie','السوق الموازية — الجزائر')+'</strong><button class="secondary" type="button" data-close>×</button></div><div data-market-body></div><p>'+tr('Taux indicatifs uniquement','أسعار استرشادية فقط')+'</p>';d.querySelector('[data-close]').onclick=()=>d.close();d.onclose=()=>d.remove();document.body.append(d);d.showModal();const body=d.querySelector('[data-market-body]');body.textContent=tr('Chargement…','جار التحميل…');await check();if(!d.isConnected)return;if(!market||market.source!=='Forex Algérie'){body.textContent=tr('Taux indisponibles','الأسعار غير متاحة');return;}let previous;try{previous=JSON.parse(seen()||'null')}catch{}const fmt=(v,i,j)=>{const delta=previous? v-previous[i][j]:0;return esc(v)+' DA'+(delta?' <small style="color:'+(delta>0?'#15803d':'#b91c1c')+'">'+(delta>0?'↑ +':'↓ ')+esc(delta.toFixed(2))+'</small>':'')};body.innerHTML='<table><thead><tr><th>'+tr('Devise','العملة')+'</th><th>'+tr('Achat','شراء')+'</th><th>'+tr('Vente','بيع')+'</th></tr></thead><tbody>'+codes.map((c,i)=>'<tr><th>'+['🇨🇦','🇪🇺','🇺🇸'][i]+' '+c+'</th>'+market.rates[c].map((v,j)=>'<td>'+fmt(v,i,j)+'</td>').join('')+'</tr>').join('')+'</tbody></table><p>'+tr('Publié le ','تاريخ النشر ')+esc(market.sourceDate)+'</p>';try{localStorage.setItem(key,signature(market))}catch{}paint();});
 const observer=new MutationObserver(()=>paint());observer.observe(document.body,{childList:true,subtree:true});check();setInterval(()=>{if(!document.hidden)check()},60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
})();

function journey97(root,st,{draw,save,append,line,parsed,reset,key}){
 const q=s=>root.querySelector(s),el=(tag,html,cls='')=>{const n=document.createElement(tag);n.className=cls;n.innerHTML=html;return n};
 const tx=(fr,ar)=>S.lang==='ar'?ar:fr;
 const names=[tx('Fournisseur et budget','المورد والميزانية'),tx('Scanner et sélectionner','مسح واختيار'),tx('Prix et état','السعر والحالة'),tx('Vérifier et acheter','المراجعة والشراء')];
 const header=el('div','','journey97-head'),nav=el('div','<button type="button" class="secondary" data-prev>‹ '+t('Précédent')+'</button><button type="button" data-next>'+t('Suivant')+' ›</button>','journey97-nav');
 const quick=el('div','<button type="button" data-loop>'+tx('Scanner en continu','مسح مستمر')+'</button><input inputmode="numeric" data-fast placeholder="IMEI"><button type="button" data-fast-add>+</button>','journey97-fast');
 const bulk=el('div','<button type="button" data-bulk class="secondary">'+tx('Modifier la sélection','تعديل المحدد')+'</button><button type="button" data-all class="secondary">'+tx('Tout cocher','تحديد الكل')+'</button>','journey97-nav');
 const settings=q('.buy-lot-settings'),cart=q('.buy-lot-cart'),manual=q('.purchase-add'),offer=q('details.buy-session'),collab=q('div.buy-session'),verified=q('[data-buy-verified]').parentElement,commit=q('[data-buy-action=commit]');
 const invoice=manual.nextElementSibling,finance=settings.nextElementSibling;
 const pay=el('div','<label>'+tx('Règlement fournisseur','الدفع للمورد')+'<select data-buy-field="settlement">'+(S.p?'<option value="later">'+tx('Affecter le financement plus tard','تحديد التمويل لاحقا')+'</option><option value="credit">'+tx('Crédit fournisseur à confirmer','دين المورد للتأكيد')+'</option><option value="full">'+tx('Caisse commune à confirmer','الصندوق المشترك للتأكيد')+'</option>':'<option value="full">'+tx('Paiement intégral','دفع كامل')+'</option>')+'</select></label>','journey97-pay');
 if(S.p)pay.insertAdjacentHTML('beforeend','<p data-fund class="muted"></p>');
 pay.querySelector('select').value=st.settlement||(S.p?'later':'full');
 st.excluded??=[];st.specs??=[];st.step=Math.max(0,Math.min(3,Number(st.step)||0));st.unpriced??=[];
 root.prepend(q('[data-session-status]'));root.prepend(header);manual.before(quick);cart.before(bulk);verified.before(pay);root.append(nav);
 manual.open=false;offer.open=false;
 const more=el('details','<summary>'+tx('Brouillons et suivi partenaire','المسودات والمتابعة')+'</summary>');collab.before(more);more.append(collab);
 for(const f of ['transport','transportCurrency'])line(f).closest('label').hidden=true;
 const account=stores.find(x=>x.id===S.s);
 const checked126=new Set(st.checked127||[]);
 const review126=el('section','<strong>'+tx('Vérification physique · manuelle ou par scan','التحقق الفعلي يدوياً أو بالمسح')+'</strong><p data-review-count aria-live="polite"></p><progress data-review-progress max="1" value="0"></progress><button type="button" data-review-scan>'+tx('Scanner pour vérifier','مسح للتحقق')+'</button><div class="journey97-fast"><input data-review-code placeholder="IMEI"><button type="button" data-review-add>+</button></div><details><summary>'+tx('Téléphones manquants','الأجهزة الناقصة')+'</summary><div data-review-missing></div></details><button type="button" class="secondary" data-review-reset>'+tx('Réinitialiser la vérification','إعادة التحقق')+'</button>','buy-lot-settings');
 cart.before(review126);
 const reviewRows126=()=>parsed().filter((x,i)=>!st.excluded[i]);
 const reviewKey126=x=>String(x.imei||x.serial||'');
 function reviewPaint126(){
  const rows=reviewRows126();for(const id of checked126)if(!st.checked127?.includes(id))checked126.delete(id);const missing=rows.filter(x=>!checked126.has(reviewKey126(x)));
  review126.hidden=st.step!==3;
  q('[data-review-count]').textContent=(rows.length-missing.length)+' / '+rows.length+' '+tx('vérifiés','تم التحقق');
  q('[data-review-progress]').max=Math.max(1,rows.length);q('[data-review-progress]').value=rows.length-missing.length;
  q('[data-review-missing]').innerHTML=missing.map(x=>'<p>'+esc(x.name+' · '+reviewKey126(x))+'</p>').join('')||tx('Aucun appareil manquant','لا أجهزة ناقصة');
 }
 function reviewScan126(code){
  if(!root.isConnected||cartScope()!==key||st.step!==3)throw Error(tx('Session modifiée','تغيرت الجلسة'));
  const ids=scanCandidates(code).map(x=>String(x.value||x.code||'')).concat(String(code).trim());
  const matches=reviewRows126().filter(x=>[x.imei,x.attributes?.imei2].some(v=>v&&ids.includes(String(v))));
  if(matches.length!==1)throw Error(tx('IMEI hors panier ou ambigu','رقم خارج السلة أو غير واضح'));
  const x=matches[0],id=reviewKey126(x);
  if(checked126.has(id))throw Error(tx('Déjà vérifié','تم التحقق سابقا'));
  checked126.add(id);st.checked127=[...checked126];save(true);draw();reviewPaint126();return '✓ '+x.name+' · '+q('[data-review-count]').textContent;
 }
 const mark=()=>{q('[data-buy-verified]').checked=false;draw();save(true);paint()};
 function paint(){
  reviewPaint126();const step=st.step;header.innerHTML='<small>'+tx('Étape','المرحلة')+' '+(step+1)+' / 4</small><strong>'+names[step]+'</strong><progress max="4" value="'+(step+1)+'"></progress>';
  for(const [node,visible] of [[settings,!step],[more,!step],[quick,step===1],[manual,step===1],[invoice,step===1],[offer,step<3],[bulk,step===2],[cart,step>0],[finance,step===3],[pay,step===3],[verified,step===3],[commit,step===3],[q('[data-buy-summary]'),step===3],[q('[data-prev]'),step>0],[q('[data-next]'),step<3]])node.hidden=!visible;
  q('[data-all]').textContent=st.rows.length&&st.rows.every((_,i)=>!st.excluded[i])?tx('Tout décocher','إلغاء تحديد الكل'):tx('Tout cocher','تحديد الكل');
  if(q('[data-fund]'))q('[data-fund]').hidden=st.settlement!=='full';
  if(step===3&&st.unpriced.some((x,i)=>x&&!st.excluded[i]))commit.disabled=true;
 }
 const edit=indices=>{
  if(!indices.length)throw Error(tx('Coche au moins un appareil','حدد جهازا'));
  const one=indices.length===1,idx=indices[0],x=parsed()[idx],spec=one?st.specs[idx]||{}:{};
  const d=document.createElement('dialog');d.className='client-dialog journey97-dialog';
  const field=(k,l,v='')=>'<label>'+esc(l)+'<input name="'+k+'" value="'+esc(v)+'"></label>';
  const sel=(k,l,opts)=>'<label>'+l+'<select name="'+k+'"><option value="">—</option>'+opts.map(([v,t])=>'<option value="'+v+'" '+(spec[k]===v?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
  d.innerHTML='<form><h3>'+esc(one?x.name:indices.length+' '+t('Téléphones'))+'</h3>'+field('model',t('Modèle'),one?x.name:'')+field('price',t('Prix négocié'),one&&!st.unpriced[idx]?Number(x.purchase_cost_minor)/100:'')+field('quote',t('Prix fournisseur'),one&&st.quotes[idx]!=null?Number(st.quotes[idx])/100:'')+sel('box',tx('Boîte','العلبة'),[['sealed',tx('Scellée','مختومة')],['open',tx('Ouverte','مفتوحة')],['none',tx('Sans boîte','بدون علبة')]])+sel('grade',t('Grade'),['A+','A','B','C'].map(v=>[v,v]))+sel('condition',tx('État','الحالة'),['Neuf','Occasion','Reconditionné','À réparer'].map(v=>[v,v]))+(one?field('battery',tx('Santé batterie (%) · vide si inconnue','صحة البطارية'),spec.battery??'')+field('cycles',tx('Cycles','دورات'),spec.cycles??'')+sel('replacement',tx('Batterie remplacée','بطارية مستبدلة'),[['yes',t('Oui')],['no',t('Non')]]):'')+'<p role="alert"></p><button type="submit">'+t('Enregistrer')+'</button><button type="button" class="secondary">'+t('Annuler')+'</button></form>';
  document.body.append(d);d.onclose=()=>d.remove();d.querySelector('[type=button]').onclick=()=>d.close();
  d.querySelector('form').onsubmit=e=>{e.preventDefault();try{
   const f=Object.fromEntries(new FormData(e.target));if(/[;\r\n]/.test(f.model))throw Error('Modèle invalide');
   if(f.battery&&(!/^\d{1,3}$/.test(f.battery)||+f.battery>100)||f.cycles&&!/^\d+$/.test(f.cycles))throw Error('Batterie invalide');
   if(f.price&&amount(f.price)==='0')throw Error('Prix requis');if(f.quote)amount(f.quote);
   if(!one&&f.price&&new Set(indices.map(i=>parsed()[i].purchase_currency)).size>1)throw Error('Sélectionne une seule devise.');
   const next=st.rows.slice();for(const i of indices){const cols=next[i].split(';');if(f.model)cols[0]=f.model.trim();if(f.price)cols[5]=f.price.replace(',','.');next[i]=cols.join(';');}
   parseInvoiceRows(next.join('\n'));st.rows=next;
   for(const i of indices){if(f.price)st.unpriced[i]=false;if(f.quote)st.quotes[i]=amount(f.quote);const obj={...st.specs[i]};for(const k of ['box','grade','condition','battery','cycles','replacement'])if(f[k]||one) obj[k]=f[k]||null;if(obj.box==='sealed')obj.battery=obj.cycles=obj.replacement=null;st.specs[i]=obj;}
   d.close();mark();
  }catch(err){d.querySelector('[role=alert]').textContent=err.message;}};d.showModal();
 };
 async function fast(imei,details={}){
  if(!/^\d{15}$/.test(imei)||cartScope()!==key||!root.isConnected)throw Error(t('IMEI invalide.'));
  if(parsed().some(x=>[x.imei,x.attributes.imei2].includes(imei)))throw Error(t('IMEI déjà dans le panier.'));
  const f={imei:{value:imei,dataset:{}}};const fields=k=>f[k]??={value:'',dataset:{}};fillScanDetails(fields,details);if(!f.name?.value)await identifyPurchase(imei,fields,()=>root.isConnected&&cartScope()===key,()=>{});
  if(cartScope()!==key||!root.isConnected)return;
  const model=f.name?.value||tx('Modèle à préciser','حدد الطراز'),o=st.offers.find(y=>y.name.toLowerCase()===model.toLowerCase());
  const i=st.rows.length;append([[model,'Téléphone',imei,f.serial?.value||'',1,o?.cost||'0',o?.currency||st.currency,0,'CAD',f.imei2?.value||''].join(';')],o?.quote?amount(o.quote):null);
  st.unpriced[i]=!o?.cost;st.specs[i]=checkedCharacteristics(Object.fromEntries(characteristicKeys.map(k=>[k,f[k]?.value])));st.imeiDetails??=new Map();st.imeiDetails.set(imei,clean({storage:f.storage?.value,color:f.color?.value}));mark();return st.rows.length+' '+t('Téléphones');
 }
 root.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;try{
  if(b.matches('[data-prev],[data-next]')){
   if(b.hasAttribute('data-next')){
    if(!st.step&&(!purchaseEnabled125(st.purchaseCountry)||!st.supplier.trim()||S.p&&!st.destination))throw Error('Choisis et active le pays de stockage, puis indique le fournisseur et la destination.');
    if(st.step&&!st.rows.some((_,i)=>!st.excluded[i]))throw Error('Sélection vide');
    if(st.step===2&&parsed().some((x,i)=>!st.excluded[i]&&(st.unpriced[i]||['Modèle à préciser','حدد الطراز'].includes(x.name))))throw Error('Complète les modèles et les prix.');
   }
   st.step+=b.hasAttribute('data-next')?1:-1;mark();header.scrollIntoView({block:'center'});
  }else if(b.matches('[data-fast-add]')){b.disabled=true;await fast(q('[data-fast]').value.trim());q('[data-fast]').value='';}
  else if(b.matches('[data-loop]'))await scanCode({imeiOnly:true,each:fast});
  else if(b.matches('[data-review-scan]'))await scanCode({imeiOnly:true,each:reviewScan126});
  else if(b.matches('[data-review-add]')){const n=q('[data-review-code]');reviewScan126(n.value.trim());n.value='';}
  else if(b.matches('[data-review-reset]')){checked126.clear();st.checked127=[];q('[data-buy-verified]').checked=false;save(true);draw();reviewPaint126();}
  else if(b.matches('[data-spec]'))edit([+b.dataset.spec]);
  else if(b.matches('[data-bulk]'))edit(st.rows.map((_,i)=>i).filter(i=>!st.excluded[i]));
  else if(b.matches('[data-all]')){st.excluded=st.rows.every((_,i)=>!st.excluded[i])?st.rows.map(()=>true):[];mark();}
 }catch(err){notify(err.message,true);}finally{if(b.matches('[data-fast-add]'))b.disabled=false;}});
 root.addEventListener('change',e=>{if(e.target.matches('[data-keep]')){st.excluded[+e.target.dataset.keep]=!e.target.checked;mark();}else paint();});
 paint();
}

async function detect97(code){
 try{const hit=await rpc('ship.lookup',{code});if(hit?.id){await shipping97(hit);return true;}const old=await rpc('ship.legacy',{code});if(old?.lot){wsOpenScope({enterprise_id:old.enterprise,partnership_id:old.partner,id:old.lot},'Lots');return true;}}catch(e){notify(e.message,true);}return false;
}
function manifest97(doc,items){
 const w=window.open('','_blank');if(!w)throw Error('Autorise les fenêtres pour imprimer.');
 const page=w.document;page.title='EXP-'+doc.id.slice(0,8);w.opener=null;
 const style=page.createElement('style');style.textContent='body{font:15px system-ui;color:#142c23}section{break-after:page}section:last-child{break-after:auto}img{width:80mm;display:block;margin:auto}p{border-bottom:1px solid #ddd;padding:6px}';page.head.append(style);
 for(let i=0;i<items.length;i+=10){
  const group=items.slice(i,i+10),title=page.title+' · '+items.length+' téléphones · '+(i/10+1)+'/'+Math.ceil(items.length/10);
  const lines=group.map(x=>[x.name,x.imei,x.imei2].filter(Boolean).join(' · '));
  const qr=qrcode(0,'M');qr.addData(String.fromCharCode(...new TextEncoder().encode([title,...lines].join('\n'))));qr.make();
  const section=page.createElement('section');section.innerHTML='<h2>'+esc(title)+'</h2><img src="'+qr.createDataURL(5,24)+'">'+lines.map(x=>'<p>'+esc(x)+'</p>').join('');page.body.append(section);
 }
 Promise.all([...page.images].map(i=>i.decode())).then(()=>w.print());
}
function fees97(items,total){
 const n=BigInt(items.length),v=BigInt(amount(total));return Object.fromEntries(items.map((x,i)=>[x.id,String(v/n+(BigInt(i)<v%n?1n:0n))]));
}
function shipPool124(stock,mode,lot){
 return stock.filter(i=>mode==='mixed'||(!!lot&&i.origin===lot));
}
function shipGroups124(pool,ids){
 const groups=new Map();
 for(const i of pool){
  const key=i.origin||'unit';
  if(!groups.has(key))groups.set(key,{key,ref:i.origin?(i.ref||'Lot')+' · '+key.slice(0,6):'Achats unitaires',items:[],selected:0});
  const group=groups.get(key);group.items.push(i);if(ids.has(i.id))group.selected++;
 }
 return [...groups.values()];
}
function toggleGroup124(group,ids,checks){
 const clear=group.items.every(i=>ids.has(i.id));
 for(const i of group.items){if(clear){ids.delete(i.id);checks.delete(i.id);}else ids.add(i.id);}
}
async function shipping97(hit=null,origin=''){
 const d=document.createElement('dialog');d.className='client-dialog journey97-dialog ship97';document.body.append(d);
 const q=s=>d.querySelector(s),btn=(k,label,secondary=false)=>'<button type="button" data-op="'+k+'" class="'+(secondary?'secondary':'')+'">'+esc(t(label))+'</button>';
 const state={request:'Demande du magasin',packing:'En préparation',transit:'En transit',partial:'Réception partielle',received:'Reçu',cancelled:'Annulé'};
 const fmtFee=v=>v?fmt(v.total,v.currency):'';
 const account=S.home.account_id;
 let list,x,h,route,mode='part',lot=origin,ids,checks,received,pool,changed=false,busy=false;
 const check=()=>{if(!d.open||account!==S.home?.account_id)throw Error('Session modifiée');};
 const error=e=>{if(d.open)q('[role=alert]').textContent=e.message;};
 d.innerHTML='<header>'+btn('back','Expéditions',true)+btn('close','Fermer',true)+'</header><p role="alert"></p><div data-body></div>';d.onclose=()=>{d.remove();if(changed&&S.home?.account_id===account){S.data.clear();render();}};d.showModal();
 const body=q('[data-body]'),draw=html=>{check();body.innerHTML=html;d.scrollTop=0;};
 async function home(){
  list=await rpc('ship.list',{});h=null;
  draw('<h2>Canada → Algérie</h2>'+(list.routes.length?'<label>Départ · destination<select data-route>'+list.routes.map((r,i)=>'<option value="'+i+'">'+esc([r.source_name+' → '+r.name,r.partner].filter(Boolean).join(' · '))+'</option>').join('')+'</select></label>'+btn('start','Préparer ou demander un envoi'):'<p>Active le stock au Canada dans Achats, puis choisis un magasin destinataire en Algérie.</p>')+'<h3>Suivi</h3>'+list.rows.map(r=>btn('open:'+r.id,state[r.phase]+' · '+r.name+' · '+r.n+' tél. · '+date(r.created_at),true)).join(''));
 }
 function cards(){
  const picking=!!q('[data-pick]'),mixed=picking&&mode==='mixed';
  const groups=picking?shipGroups124(pool,ids):[];
  const filter=q('[data-source]'),bar=q('[data-groups]');
  if(bar){
   bar.hidden=!mixed;
   const current=filter.value;
   filter.innerHTML='<option value="">Toutes les origines</option>'+groups.map(g=>'<option value="'+esc(g.key)+'">'+esc(g.ref)+' ('+g.selected+'/'+g.items.length+')</option>').join('');
   filter.value=mixed&&groups.some(g=>g.key===current)?current:'';
   const group=groups.find(g=>g.key===filter.value);
   const b=q('[data-op=group]');b.hidden=!group||group.key==='unit';
   if(group)b.textContent=group.selected===group.items.length?'Retirer ce lot':'Ajouter tout ce lot';
   q('[data-breakdown]').textContent=groups.filter(g=>g.selected).map(g=>g.ref+' × '+g.selected).join(' · ');
  }
  const arr=!picking?x.items:mixed&&filter.value?groups.find(g=>g.key===filter.value).items:pool;
  if(picking){
   q('[data-op=save]').disabled=!ids.size&&(x.sender||!q('[data-wish]')?.value.trim());
   q('[data-op=scan]').disabled=!pool.length;
   q('[data-op=add]').disabled=!pool.length;
  }else if(q('[data-op=receive]'))q('[data-op=receive]').disabled=!received.size;
  q('[data-items]').innerHTML=arr.map(i=>'<label class="journey97-item">'+(picking?'<input type="checkbox" data-id="'+i.id+'" '+(ids.has(i.id)?'checked ':'')+(mode==='full'?'disabled':'')+'>':'')+'<span><strong>'+esc(i.name)+'</strong><small>'+esc([deviceIdentity(i),i.ref,i.box,i.battery!=null?i.battery+'%':''].filter(Boolean).join(' · '))+'</small></span><b>'+(i.received?'Reçu':received.has(i.id)||checks.has(i.id)&&picking?'✓':'')+'</b>'+(!picking&&received.has(i.id)&&!i.received?btn('undo:'+i.id,'Retirer le scan',true):'')+'</label>').join('');
  q('[data-count]').textContent=picking?ids.size+' sélectionnés'+(x.sender?' · '+checks.size+' vérifiés · '+(ids.size-checks.size)+' à vérifier':''):x.items.filter(i=>i.received).length+' reçus / '+x.items.length+' · '+received.size+' scannés';
 }
 const scanUi=()=>'<div class="journey97-fast">'+btn('scan','Scanner')+'<input inputmode="numeric" placeholder="IMEI" data-code>'+btn('add','+')+'</div>';
 function selectPool(){
  pool=shipPool124(x.stock,mode,lot);
  const available=new Set(pool.map(i=>i.id));
  ids=mode==='full'?available:new Set([...ids].filter(id=>available.has(id)));
  checks=new Set([...checks].filter(id=>ids.has(id)));
  cards();
 }
 function picker(){
  const lots=new Map(x.stock.filter(i=>i.origin).map(i=>[i.origin,i.ref]));
  if(!h&&!lots.has(lot)){if(origin)throw Error('Lot absent de ce trajet. Vérifie la destination ou le stock restant.');lot=lots.keys().next().value||'';if(!lot)mode='mixed';}
  draw('<h3 data-pick>'+esc(x.sender?'Préparer l’envoi':'Demander au partenaire')+' · '+esc(x.destination)+'</h3>'+(h?'<p>'+esc(h.wishes||'')+'</p>':'<select data-mode><option value="part">Une partie du lot</option><option value="full">Tout le stock restant du lot</option><option value="mixed">Combiner plusieurs lots ou achats unitaires</option></select><select data-lot>'+[...lots].map(([id,n])=>'<option value="'+id+'">'+esc(n)+' · '+esc(id.slice(0,6))+'</option>').join('')+'</select><textarea data-wish maxlength="1500" placeholder="Modèles, quantités ou instructions"></textarea>')+'<div data-groups hidden><label>Lot d’origine<select data-source></select></label>'+btn('group','Ajouter tout ce lot',true)+'<small data-breakdown></small></div>'+scanUi()+'<strong data-count></strong>'+btn('save',h?'Confirmer la préparation':x.sender?'Créer l’expédition':'Envoyer la demande')+'<div data-items></div>');
  if(!h){if(!lots.size){q('[data-mode]').querySelectorAll('option:not([value=mixed])').forEach(o=>o.disabled=true);}q('[data-mode]').value=mode;q('[data-lot]').value=lot;q('[data-lot]').hidden=mode==='mixed';}
  selectPool();
 }
 function tariff(v){
  return '<fieldset><legend>Transport</legend><select data-cur><option>DZD</option><option '+(v?.currency==='CAD'?'selected':'')+'>CAD</option></select><select data-kind><option value="total">Total à répartir</option><option value="item" '+(v?'selected':'')+'>Par téléphone</option></select><input data-total placeholder="Montant total" inputmode="decimal" '+(v?'hidden':'')+'><div data-unit '+(v?'':'hidden')+'>'+x.items.map(i=>'<label>'+esc(i.name+' · '+i.imei)+'<input inputmode="decimal" data-fee="'+i.id+'" value="'+(v?v.fees[i.id]/100:'')+'"></label>').join('')+'</div></fieldset>';
 }
 async function view(id,first){
  x=await rpc('ship.get',{id});check();h=x.doc;mode=h.mode;lot=h.origin;ids=new Set(x.items.map(i=>i.id));checks=new Set(x.items.filter(i=>i.checked).map(i=>i.id));received=new Set();
  const prep=['packing','request'].includes(h.phase),arrival=x.receiver&&['partial','transit'].includes(h.phase),v=h.approved||h.proposal||h.quote;
  if(arrival){
   received=new Set(await rpc('ship.check127',{id:h.id,rev:h.rev,...(first&&x.items.some(i=>i.id===first&&!i.received)?{item:first,checked:true}:{})}));check();
  }
  let html='<h2>'+esc(state[h.phase])+' · '+esc(x.destination)+'</h2><p>'+esc(h.wishes||'')+'</p>';
  if(prep&&x.sender)html+=btn('edit',h.phase==='request'?'Modifier et confirmer':'Scanner ou modifier la sélection');
  if(h.phase==='packing'&&x.sender)html+='<p>'+checks.size+' / '+ids.size+' vérifiés</p>'+(checks.size===ids.size?'<input data-carrier placeholder="Transporteur">'+tariff()+btn('send','Confirmer la remise au transporteur'):'<p>Scanne ou saisis chaque IMEI avant la remise.</p>');
  if(prep&&(x.sender||x.owner&&h.phase==='request'))html+=btn('cancel','Annuler l’envoi',true);
  if(h.quote){
   html+='<p>'+esc(h.carrier)+' · Tarif de départ '+esc(fmtFee(h.quote))+'</p><h3>'+esc(h.approved?'Transport validé':h.proposal?'Tarif à confirmer':'Transport prévu')+' · '+esc(fmtFee(v))+'</h3><small>Paiement à enregistrer séparément en caisse.</small>'+btn('print','Imprimer le bon QR',true);
   if(x.owner&&!h.approved)html+='<details><summary>Confirmer ou modifier le tarif</summary>'+tariff(v)+btn('fee','Proposer le tarif final')+'</details>';
   if(x.sender&&h.proposal&&!h.approved)html+='<details><summary>Vérifier la répartition</summary>'+x.items.map(i=>'<p>'+esc(i.imei+' · '+fmt(v.fees[i.id],v.currency))+'</p>').join('')+btn('approve','Valider le tarif')+btn('reject','Refuser',true)+'</details>';
   if(arrival)html+='<p>Vérifie le tarif avant de confirmer les appareils reçus.</p>';
   html+=btn('incident','Signaler un écart',true);
  }
  if(arrival)html+='<div class="track127 receipt129"><h3>Réception physique</h3><strong data-count></strong><small>Scans enregistrés · stock inchangé avant confirmation</small>'+scanUi()+btn('receive','Confirmer les appareils scannés')+'</div>';
  else if(['partial','transit'].includes(h.phase))html+='<p>En attente du contrôle par le magasin destinataire.</p>';
  draw(html+(arrival?'':'<strong data-count></strong>')+'<div data-items></div><details><summary>Historique</summary>'+x.history.map(e=>'<p>'+esc([date(e.at),e.action,e.note].filter(Boolean).join(' · '))+'</p>').join('')+'</details>');cards();
 }
 async function scan(code){
  check();const pick=q('[data-pick]'),i=(pick?pool:x.items).find(i=>code&&[i.imei,i.imei2].includes(code));
  if(!i||i.received)throw Error('IMEI inattendu ou déjà reçu');
  if(pick&&mode==='mixed'&&q('[data-source]').value&&q('[data-source]').value!==(i.origin||'unit'))throw Error('Cet IMEI appartient à une autre origine. Change le filtre.');
  if(pick?(x.sender?checks:ids).has(i.id):received.has(i.id))throw Error('IMEI déjà scanné');
  if(pick){ids.add(i.id);if(x.sender)checks.add(i.id);}else{received=new Set(await rpc('ship.check127',{id:h.id,rev:h.rev,item:i.id,checked:true}));check();}
  cards();return q('[data-count]').textContent;
 }
 d.oninput=e=>{if(e.target.matches('[data-wish]'))q('[data-op=save]').disabled=!ids.size&&(x.sender||!e.target.value.trim());};
 d.onkeydown=e=>{if(e.key==='Enter'&&e.target.matches('[data-code]')){e.preventDefault();q('[data-op=add]').click();}};
 d.onchange=e=>{
  const n=e.target;
  if(n.matches('[data-source]'))return cards();
  if(n.matches('[data-mode],[data-lot]')){
   if(ids.size&&!confirm('Changer la sélection et effacer les contrôles en cours ?')){q('[data-mode]').value=mode;q('[data-lot]').value=lot;return;}
   mode=q('[data-mode]').value;lot=q('[data-lot]').value;q('[data-lot]').hidden=mode==='mixed';ids.clear();checks.clear();selectPool();}
  if(n.matches('[data-id]')){if(n.checked)ids.add(n.dataset.id);else{ids.delete(n.dataset.id);checks.delete(n.dataset.id);}cards();}
  if(n.matches('[data-kind]')){q('[data-total]').hidden=n.value!=='total';q('[data-unit]').hidden=n.value==='total';}
 };
 d.onclick=async e=>{
  const b=e.target.closest('[data-op]');if(!b||busy)return;
  let op=b.dataset.op;busy=true;b.disabled=true;q('[role=alert]').textContent='';
  try{
   check();
   if(op==='close')return d.close();
   if(op==='back'){origin='';return await home();}
   if(op==='print')return manifest97(h,x.items);
   if(op.startsWith('open:'))return await view(op.slice(5));
   if(op==='start'){route=list.routes[+q('[data-route]').value];x=await rpc('ship.options',route);ids=new Set();checks=new Set();received=new Set();lot=origin;mode='part';return picker();}
   if(op.startsWith('undo:')){received=new Set(await rpc('ship.check127',{id:h.id,rev:h.rev,item:op.slice(5),checked:false}));cards();return;}
   if(op==='edit')return picker();
   if(op==='group'){
    const group=shipGroups124(pool,ids).find(g=>g.key===q('[data-source]').value);
    if(mode!=='mixed'||!group||group.key==='unit')return;
    if(group.items.some(i=>checks.has(i.id))&&group.selected===group.items.length&&!confirm('Retirer aussi les appareils vérifiés de ce lot ?'))return;
    toggleGroup124(group,ids,checks);cards();return;
   }
   if(op==='scan')return await scanCode({imeiOnly:true,each:scan});
   if(op==='add'){await scan(q('[data-code]').value.trim());q('[data-code]').value='';q('[data-code]').focus();return;}
   let payload=h?{id:h.id,rev:h.rev}:{src:route.src,pid:route.pid,dest:route.dest,mode,origin:mode==='mixed'?null:lot||null,wishes:q('[data-wish]').value};
   if(op==='save'){if(h?.phase==='request'&&x.items.some(i=>!ids.has(i.id))&&!confirm('Des appareils demandés sont retirés ou indisponibles. Confirmer la liste modifiée ?'))return;op=h?'pack':'new';Object.assign(payload,{ids:[...ids],checked:[...checks]});}
   if(op==='receive'){if(!received.size||!x.receiver)throw Error('Scanne les appareils reçus');payload.ids=[...received];}
   if(op==='incident'||op==='reject'){payload.note=prompt('Motif');if(!payload.note?.trim())return;}
   if(op==='send'||op==='fee'){
    payload.currency=q('[data-cur]').value;payload.fees=q('[data-kind]').value==='total'?fees97(x.items,q('[data-total]').value):Object.fromEntries([...d.querySelectorAll('[data-fee]')].map(n=>[n.dataset.fee,amount(n.value)]));
    if(op==='send')payload.carrier=q('[data-carrier]').value.trim();
    if(!confirm(b.textContent+' · '+fmt(Object.values(payload.fees).reduce((v,n)=>v+BigInt(n),0n),payload.currency)+' ?'))return;
   }else if(['approve','cancel','receive'].includes(op)&&!confirm(b.textContent+' ?'))return;
   const r=await write('ship.'+op,payload,crypto.randomUUID());changed=true;await view(r.id);
  }catch(err){error(err);}finally{busy=false;b.disabled=false;}
 };
 try{if(hit)await view(hit.id,hit.item);else await home();}catch(e){error(e);}
}

Object.assign(AR,{'Lieu de stockage':'مكان التخزين','Sans magasin':'بدون متجر','Sans magasin physique':'بدون متجر فعلي','Pays d’achat et de stockage':'بلد الشراء والتخزين','Activer le stock dans ce pays':'تفعيل المخزون في هذا البلد','Stock activé':'المخزون مفعل','Lots personnels':'الدفعات الشخصية','Lot personnel':'دفعة شخصية','Pays de destination':'بلد الوجهة'});
function bindCountry125(){
 for(const button of document.querySelectorAll('[data-country-activate125]')){
  const wrap=button.closest('.country125'),select=wrap.querySelector('select'),form=wrap.closest('form');
  const paint=()=>{const active=purchaseEnabled125(select.value);button.disabled=!select.value||active;button.textContent=t(active?'Stock activé':'Activer le stock dans ce pays');};
  select.addEventListener('change',()=>{paint();if(form?.elements.purchase_currency){form.elements.purchase_currency.value=purchaseCurrency125(select.value);if(!S.p)form.elements.commercial_country.value=select.value;}});
  button.onclick=async()=>{const country=select.value,ctx=context(),key=cartScope();if(!['CA','DZ'].includes(country)||!owner()||!confirm('Activer un stock sans magasin en '+(country==='CA'?'Canada':'Algérie')+' pour cette entreprise ?'))return;button.disabled=true;
   try{await write('stock.country.enable',{enterprise_id:ctx.enterprise_id,country},crypto.randomUUID());if(key===cartScope()){S.countryList125=[...new Set([...(S.countryList125||[]),country])];paint();notify(t('Stock activé'));}}
   catch(e){notify(e.message,true);paint();}
  };paint();
 }
}
async function viewPersonalLots125(){
 if(!S.e||!owner())return emptyScope();
 if(!S.lot){
  const [rows,drafts]=await Promise.all([list('personal.lots'),drafts127()]);
  return drafts+section('Lots personnels',table(['Lot','Téléphones','Vendus','En transit',''],rows.map(l=>[esc(l.reference),esc(l.items),esc(l.sold),esc(l.transit),btn('Ouvrir',()=>{S.lot=l.id;})])));
 }
 const [v,tracking]=await Promise.all([list('personal.lot',{lot_id:S.lot}),rpc('ship.progress',{lots:[S.lot]})]),items=v.items,lot=v.lot;
 const counts=items.reduce((m,x)=>(m[x.status]=(m[x.status]||0)+1,m),{});
 return section('Lot personnel',btn('Retour aux lots',()=>{S.lot='';})+'<h2>'+esc(lot.reference)+'</h2>'+shipPanel127(lot,tracking[lot.id],true)+'<div class="lot-summary-grid">'+[['Téléphones',items.length],['Disponibles',counts.available||0],['En transit',counts.transit||0],['Vendus',counts.sold||0]].map(([name,x])=>tile(name,x,'Stock')).join('')+'</div>'+(items.some(x=>x.status==='available'&&x.country==='CA')?'<button type="button" data-shipment="'+esc(lot.id)+'">'+t('Expédier')+'</button>':'')+
  table(['Téléphone','Pays','État','Achat','Transport',''],items.map(i=>[esc(i.name+' · '+deviceIdentity(i)),esc(i.country||'—'),esc(t(statusMap[i.status]||i.status)),fmt(i.purchase_cost_minor,i.purchase_currency),i.transport_currency?fmt(i.transport_cost_minor,i.transport_currency):'—',btn('Voir la fiche',()=>{S.s=i.store_id||'';S.noStore=!S.s;stockLookup(i.id,i.id);})])));
}
async function personalCommerce125(i){
 const ctx={...context(),store_id:null,partnership_id:null},country=i.physical_country,cur=purchaseCurrency125(country),key=cartScope();
 if(i.status==='sold'){
  try{const data=await read('device.commerce',{...ctx,inventory_id:i.id});const s=data.sale;if(s)return section('Vente personnelle','<p>'+esc(fmt(s.total_minor,s.currency))+' · '+esc(date(s.created_at))+'</p>');}catch{}
  return '';
 }
 if(i.status!=='available'||!cur||i.commercial_country!==country)return '';
 const wallets=(await read('wallets',ctx)).filter(w=>w.currency===cur);
 if(!wallets.length)return '<p>'+esc(t('Aucune caisse compatible.'))+'</p>';
 return '<details class="device-action"><summary>'+uiIcon('Ventes')+'<span>'+esc(t('Vendre au comptant'))+'</span></summary>'+form('Confirmer la vente',fixedCash131('wallet_id',wallets,cur)+coin('amount','Prix de vente ('+cur+')')+field('warranty','Garantie','text','',false),(d,k)=>{
  if(cartScope()!==key||S.device!==i.id)throw Error(t('Actualise la fiche.'));
  const total=amount(d.amount);if(BigInt(total)<=0n)throw Error(t('Montant incorrect.'));
  return mutations('sale.create',{...ctx,inventory_id:i.id,quantity:1,wallet_id:d.wallet_id,amount_minor:total,paid_minor:total,warranty:d.warranty},k);
 })+'</details>';
}
