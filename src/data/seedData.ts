import {
  BankingConfig,
  Department,
  EmailTemplate,
  IntegrationsConfig,
  LegalPage,
  Product,
  PublicStoreConfig,
  ThreadColourOption,
} from '../types/domain';
import { STORE_IMAGES } from '../constants/images';

export const STANDARD_THREAD_COLOURS: ThreadColourOption[] = [
  { name: 'Warm Gold', hex: '#A9894C' },
  { name: 'XL Navy', hex: '#17233C' },
  { name: 'Crisp Ivory', hex: '#F4F1EA' },
  { name: 'Muted Sage', hex: '#5E7866' },
  { name: 'Charcoal Slate', hex: '#3B4252' },
  { name: 'Champagne', hex: '#C8B89A' },
];

export const DEFAULT_PUBLIC_CONFIG: PublicStoreConfig = {
  id: 'public',
  storeName: 'XL Media',
  logoText: 'XL MEDIA',
  logoUrl: '',
  logoLightUrl: '',
  faviconUrl: '',
  tagline: 'Thoughtful gifts. Beautiful details. Made to mean more.',
  contactEmail: '[Configure Contact Email in Admin]',
  whatsappNumber: '[Configure WhatsApp Number in Admin]',
  operatingArea: 'Johannesburg, Sandton & Greater Gauteng, South Africa',
  legalEntityType: 'Sole Proprietorship (Unincorporated Trading Identity)',
  legalSellerName: '[Configure Proprietor Legal Name in Admin]',
  tradingName: 'XL Media',
  sellerType: 'sole_proprietor',
  legalDisclosure:
    'XL Media currently operates as a trading name of an unincorporated sole proprietorship based in Gauteng, South Africa. Update this disclosure inside Admin → Settings if and when formal CIPC registration is completed.',
  registrationNumber: 'Not applicable — Sole Proprietorship (Update in Admin if registered)',
  physicalAddress: '',
  legalServiceAddress: '',
  collectionAddress: '',
  courierReturnsAddress: '',
  businessPhone: '',
  websiteUrl: '',
  supportHours: '[Configure Support Hours in Admin]',
  supportResponseTime: '[Configure Support Response Time in Admin]',
  deliveryTimeframe:
    'In-stock Gauteng orders are typically dispatched 2–5 working days after payment verification. Personalised and made-to-order items typically require 7–14 working days after deposit verification, plus courier transit time. Product pages show item-specific lead times. These are good-faith estimates: if we cannot deliver on time we will notify you and offer a revised date, alternative or refund where required by law.',
  returnsPolicySummary:
    'Defective or incorrect items are covered by the Consumer Protection Act rights (including sections 55–56). Personalised items are subject to the limits explained in our Returns & Refunds Policy. Nothing in our policies removes rights you cannot lawfully waive.',
  accreditationDetails: 'No industry accreditation or self-regulatory scheme membership is claimed unless stated here by the owner.',
  popiaInformationOfficerName: '',
  popiaInformationOfficerPosition: '[Configure Information Officer Position in Admin]',
  popiaInformationOfficerEmail: '',
  popiaInformationOfficerPhone: '',
  popiaInformationOfficerRegistrationStatus:
    '[Configure Information Officer Registration Status — do not claim registered unless confirmed]',
  popiaInformationOfficerRegistrationReference: '',
  popiaInformationOfficerRegisteredDate: '',
  informationRegulatorContact:
    'Information Regulator (South Africa) — see https://inforeg.org.za for current contact and complaint details.',
  privacyContact: '',
  privacyRequestMethod: '[Configure how data subjects submit privacy requests in Admin]',
  privacyDataCategories: '[Configure personal information categories in Admin]',
  privacyProcessingPurposes: '[Configure personal information processing purposes in Admin]',
  privacyOperators: '[Configure operators / processors in Admin]',
  privacyRetention: '[Configure data retention periods in Admin]',
  privacySecurityContact: '[Configure privacy security contact in Admin]',
  securityIncidentEscalation: '[Configure security incident escalation procedure in Admin]',
  deliveryPolicySummary:
    'Courier delivery across Johannesburg, Sandton, and Greater Gauteng. National South African delivery options available by arrangement.',
  deliveryChargesInfo: '[Configure delivery charges and calculation in Admin]',
  orderProcessingInfo: '[Configure order processing and dispatch information in Admin]',
  standardDeliveryFee: 95,
  freeDeliveryThreshold: 1500,
  collectionEnabled: true,
  collectionLocation: '[Configure Sandton / Johannesburg Collection Point in Admin]',
  collectionInstructions:
    'By scheduled appointment only once your full balance has been verified and your order status reads Ready for Collection/Dispatch.',
  defaultDepositPercentage: 50,
  currency: 'ZAR',
  vatRegistered: false,
  vatRate: 0,
  vatNumber: 'Not VAT registered (Update in Admin if applicable)',
  socialInstagram: '',
  socialFacebook: '',
  socialTikTok: '',
  announcementBanner: '50% EFT deposit on made-to-order personalised gifts · Johannesburg & Gauteng delivery',
};

export const DEFAULT_BANKING_CONFIG: BankingConfig = {
  id: 'banking',
  bankName: '[Configure Bank Name in Admin]',
  accountHolder: '[Configure Account Holder / Proprietor Name]',
  accountType: '[Configure Account Type — e.g. Cheque / Savings]',
  accountNumber: '[Configure Account Number in Admin]',
  branchCode: '[Configure Branch Code in Admin]',
  paymentInstructions:
    'Please use your exact order number (e.g. XL-000001) as your EFT payment reference. Orders are processed only after the store owner confirms funds reflected in the bank account.',
  isConfigured: false,
};

export const DEFAULT_INTEGRATIONS_CONFIG: IntegrationsConfig = {
  id: 'integrations',
  activePaymentMethod: 'eft',
  enabledGateways: ['eft'],
  autoDeductStockOnConfirm: true,
  lowStockAlertsEnabled: true,
  inventorySyncMode: 'manual',
  inventoryWebhookUrl: '',
  emailMode: 'draft_only',
  whatsappMode: 'draft_only',
};

export const DEFAULT_DEPARTMENTS: Department[] = [
  {
    id: 'dept-couples',
    slug: 'couples-romance',
    name: 'Couples & Romance',
    description:
      'His and Hers embroidered towel sets, matching waffle bathrobes, personalised throws, and milestone anniversary keepsakes.',
    editorialNote: 'Paired linen crafted for shared spaces and anniversaries.',
    heroImage: STORE_IMAGES.couplesTowels,
    subcategories: [
      'His and Hers towel sets',
      'Personalised bath towels',
      'Matching bathrobes',
      'Personalised blankets',
      'Anniversary gifts',
      "Valentine's Day gifts",
      'Matching accessories',
    ],
    sortOrder: 1,
    active: true,
    featured: true,
  },
  {
    id: 'dept-weddings',
    slug: 'weddings-celebrations',
    name: 'Weddings & Celebrations',
    description:
      'Bride and groom gifts, morning preparation robes, bridesmaid and groomsmen sets, engagement pieces, and monogrammed keepsakes.',
    editorialNote: 'Timeless pieces for wedding mornings and celebrations.',
    heroImage: STORE_IMAGES.weddingRobes,
    subcategories: [
      'Bride and groom gifts',
      'Bridesmaid gifts',
      'Groomsmen gifts',
      'Wedding morning robes',
      'Engagement gifts',
      'Personalised wedding keepsakes',
      'Wedding gift sets',
    ],
    sortOrder: 2,
    active: true,
    featured: true,
  },
  {
    id: 'dept-baby',
    slug: 'baby-little-ones',
    name: 'Baby & Little Ones',
    description:
      'Heirloom knitted baby blankets, hooded embroidered towels, newborn gift bundles, nursery bags, and first birthday treasures.',
    editorialNote: 'Soft organic cotton finished with gentle stitched detail.',
    heroImage: STORE_IMAGES.babyBlanket,
    subcategories: [
      'Personalised baby blankets',
      'Embroidered baby towels',
      'Newborn gift sets',
      'Personalised baby bags',
      'Nursery accessories',
      'First birthday gifts',
    ],
    sortOrder: 3,
    active: true,
    featured: true,
  },
  {
    id: 'dept-home',
    slug: 'home-living',
    name: 'Home & Living',
    description:
      'Tailored Belgian linen cushions, heavy waffle throws, monogrammed guest towel sets, kitchen textiles, and serene home storage.',
    editorialNote: 'Architectural textures in understated neutral tones.',
    heroImage: STORE_IMAGES.homeLinen,
    subcategories: [
      'Personalised cushions',
      'Throws and blankets',
      'Personalised towel sets',
      'Kitchen textiles',
      'Storage and organisation',
      'Home accessories',
    ],
    sortOrder: 4,
    active: true,
    featured: true,
  },
  {
    id: 'dept-pets',
    slug: 'pets-their-people',
    name: 'Pets & Their People',
    description:
      'Quilted personalised pet blankets, woven cotton bandanas, custom pet beds, and matching owner-and-pet accessories.',
    editorialNote: 'Durable, washable textiles stitched with their name.',
    heroImage: STORE_IMAGES.petKeepsake,
    subcategories: [
      'Personalised pet blankets',
      'Pet bandanas',
      'Personalised pet accessories',
      'Matching owner-and-pet gifts',
      'Pet beds',
    ],
    sortOrder: 5,
    active: true,
    featured: true,
  },
  {
    id: 'dept-occasions',
    slug: 'gifts-every-occasion',
    name: 'Gifts for Every Occasion',
    description:
      "Curated birthday presents, Mother's & Father's Day keepsakes, festive Christmas sets, graduation mementos, and thank-you gifts.",
    editorialNote: 'Ready-to-gift boxes made personal with names or dates.',
    heroImage: STORE_IMAGES.heroLinen,
    subcategories: [
      'Birthday gifts',
      "Mother's Day gifts",
      "Father's Day gifts",
      'Christmas gifts',
      'Graduation gifts',
      'Thank-you gifts',
      'Personalised keepsakes',
    ],
    sortOrder: 6,
    active: true,
    featured: true,
  },
  {
    id: 'dept-corporate',
    slug: 'corporate-custom-orders',
    name: 'Corporate & Custom Orders',
    description:
      'Branded executive gift sets, employee welcome boxes, client appreciation gifts, and bespoke bulk embroidery orders across Gauteng.',
    editorialNote: 'Tailored quotations for teams, events, and hospitality.',
    heroImage: STORE_IMAGES.weddingRobes,
    subcategories: [
      'Branded gift sets',
      'Employee gifts',
      'Client appreciation gifts',
      'Personalised merchandise',
      'Bulk orders',
      'Promotional gifts',
    ],
    sortOrder: 7,
    active: true,
    featured: false,
  },
  {
    id: 'dept-everyday',
    slug: 'everyday-finds',
    name: 'Everyday Finds',
    description:
      'Practical home staples, beauty and travel pouches, and thoughtfully chosen lifestyle pieces available for standard purchase.',
    editorialNote: 'Clean everyday essentials selected by XL Media.',
    heroImage: STORE_IMAGES.homeLinen,
    subcategories: [
      'Beauty accessories',
      'Travel accessories',
      'Practical home products',
      'Lifestyle accessories',
      'Affordable everyday discoveries',
    ],
    sortOrder: 8,
    active: true,
    featured: false,
  },
];

export const DEFAULT_PRODUCTS: Product[] = [
  {
    id: 'prod-his-hers-towels',
    slug: 'his-and-hers-monogram-bath-towel-set',
    sku: 'XL-CPL-001',
    name: 'His & Hers Monogram Bath Towel Set',
    departmentId: 'dept-couples',
    subcategory: 'His and Hers towel sets',
    shortDescription: 'Pair of heavyweight 600gsm cotton bath sheets finished with custom laurel monogram embroidery.',
    description:
      'A refined set of two plush 600gsm long-staple cotton bath towels designed for couples, anniversaries, and housewarmings. Each towel is individually embroidered to order with your chosen name or initials and thread shade, tied in woven cotton ribbon. Sample catalogue item — pricing and lead times can be adjusted in Admin.',
    price: 920,
    orderMode: 'personalised_preorder',
    depositPercentage: 50,
    images: [STORE_IMAGES.couplesTowels, STORE_IMAGES.heroLinen],
    colours: [
      { name: 'Navy & Crisp White Pair', hex: '#17233C', fabricTone: 'dark' },
      { name: 'Double Crisp White', hex: '#F6F5F2', fabricTone: 'light' },
      { name: 'Double Deep Navy', hex: '#10192C', fabricTone: 'dark' },
      { name: 'Stone & Sage Pair', hex: '#5E7866', fabricTone: 'neutral' },
    ],
    sizes: ['Bath Towel (70 × 140 cm)', 'Bath Sheet (90 × 160 cm)'],
    personalisationEnabled: true,
    personalisationFields: [
      {
        key: 'first_name',
        label: 'First Towel Name / Initials',
        type: 'text',
        required: true,
        maxLength: 16,
        placeholder: 'e.g. Thabo or T.M.',
        helperText: 'Embroidered on Towel 1 (exact spelling as entered).',
      },
      {
        key: 'second_name',
        label: 'Second Towel Name / Initials',
        type: 'text',
        required: true,
        maxLength: 16,
        placeholder: 'e.g. Lerato or L.M.',
        helperText: 'Embroidered on Towel 2.',
      },
      {
        key: 'thread_colour',
        label: 'Thread Colour',
        type: 'thread_colour',
        required: true,
        threadOptions: STANDARD_THREAD_COLOURS,
      },
      {
        key: 'placement',
        label: 'Embroidery Placement',
        type: 'select',
        required: true,
        options: ['Centre above header band', 'Bottom right corner'],
      },
      {
        key: 'special_date',
        label: 'Optional Date Below Monogram',
        type: 'text',
        required: false,
        maxLength: 14,
        placeholder: 'e.g. 14.02.2026',
      },
    ],
    leadTimeLabel: '7–12 working days (made to order)',
    availability: 'preorder',
    stockQuantity: 25,
    lowStockThreshold: 5,
    trackInventory: false,
    featured: true,
    bestSeller: true,
    isSample: true,
    monogramPreviewStyle: 'laurel',
  },
  {
    id: 'prod-wedding-robes',
    slug: 'paired-waffle-wedding-morning-robes',
    sku: 'XL-WED-001',
    name: 'Paired Waffle Wedding Morning Robes',
    departmentId: 'dept-weddings',
    subcategory: 'Wedding morning robes',
    shortDescription: 'Two tailored cotton waffle-weave bathrobes presented in a rigid keepsake box with ribbon.',
    description:
      'Breathable textured waffle-weave cotton robes crafted for relaxed wedding mornings, honeymoons, and bridal suites. Personalise the chest pocket or back yoke with initials, titles, or the wedding date. Presented in a structured matte keepsake gift box. Sample catalogue item — configurable in Admin.',
    price: 1680,
    orderMode: 'personalised_preorder',
    depositPercentage: 50,
    images: [STORE_IMAGES.weddingRobes, STORE_IMAGES.heroLinen],
    colours: [
      { name: 'Ivory & Slate Navy Pair', hex: '#243559', fabricTone: 'dark' },
      { name: 'Double Soft Ivory', hex: '#F3EFE6', fabricTone: 'light' },
      { name: 'Double Warm Stone', hex: '#DDD7CB', fabricTone: 'light' },
    ],
    sizes: ['S/M + L/XL', 'S/M + S/M', 'L/XL + L/XL', 'L/XL + XXL'],
    personalisationEnabled: true,
    personalisationFields: [
      {
        key: 'robe_one_text',
        label: 'Robe 1 Name / Title',
        type: 'text',
        required: true,
        maxLength: 18,
        placeholder: 'e.g. Bride or N.K.',
      },
      {
        key: 'robe_two_text',
        label: 'Robe 2 Name / Title',
        type: 'text',
        required: true,
        maxLength: 18,
        placeholder: 'e.g. Groom or S.K.',
      },
      {
        key: 'wedding_date',
        label: 'Wedding Date (Optional)',
        type: 'date',
        required: false,
      },
      {
        key: 'thread_colour',
        label: 'Thread Colour',
        type: 'thread_colour',
        required: true,
        threadOptions: STANDARD_THREAD_COLOURS,
      },
      {
        key: 'placement',
        label: 'Embroidery Placement',
        type: 'select',
        required: true,
        options: ['Left chest crest', 'Upper back script', 'Cuff initials'],
      },
    ],
    leadTimeLabel: '10–14 working days (made to order)',
    availability: 'preorder',
    stockQuantity: 18,
    lowStockThreshold: 4,
    trackInventory: false,
    featured: true,
    bestSeller: true,
    isSample: true,
    monogramPreviewStyle: 'classic',
  },
  {
    id: 'prod-baby-blanket',
    slug: 'heirloom-cable-knit-baby-blanket',
    sku: 'XL-BBY-001',
    name: 'Heirloom Cable-Knit Baby Blanket',
    departmentId: 'dept-baby',
    subcategory: 'Personalised baby blankets',
    shortDescription: 'Organic combed cotton cable-knit blanket with sage blanket-stitch edge and embroidered name.',
    description:
      'Designed as a lasting newborn keepsake, our breathable 100% cotton cable-knit blanket softens with every wash. Finished with a delicate corner embroidery featuring baby’s first name and optional birth date. Ideal for baby showers, hospital welcome gifts, and first birthdays. Sample catalogue item.',
    price: 600,
    orderMode: 'personalised_preorder',
    depositPercentage: 50,
    images: [STORE_IMAGES.babyBlanket],
    colours: [
      { name: 'Chalk Ivory / Sage Trim', hex: '#F3EFE7', fabricTone: 'light' },
      { name: 'Chalk Ivory / Navy Trim', hex: '#17233C', fabricTone: 'light' },
      { name: 'Pure Warm Ivory', hex: '#FAF8F4', fabricTone: 'light' },
    ],
    sizes: ['Cot & Stroller (80 × 100 cm)'],
    personalisationEnabled: true,
    personalisationFields: [
      {
        key: 'baby_name',
        label: "Baby's First Name",
        type: 'text',
        required: true,
        maxLength: 16,
        placeholder: 'e.g. Amara',
      },
      {
        key: 'birth_date',
        label: 'Birth Date (Optional)',
        type: 'text',
        required: false,
        maxLength: 16,
        placeholder: 'e.g. 12 Aug 2026',
      },
      {
        key: 'thread_colour',
        label: 'Thread Colour',
        type: 'thread_colour',
        required: true,
        threadOptions: STANDARD_THREAD_COLOURS,
      },
      {
        key: 'gift_note',
        label: 'Printed Gift Card Message (Optional)',
        type: 'textarea',
        required: false,
        maxLength: 140,
        placeholder: 'Short welcome note included on a linen card.',
      },
    ],
    leadTimeLabel: '7–10 working days (made to order)',
    availability: 'preorder',
    stockQuantity: 30,
    lowStockThreshold: 5,
    trackInventory: false,
    featured: true,
    bestSeller: true,
    isSample: true,
    monogramPreviewStyle: 'script',
  },
  {
    id: 'prod-belgian-linen-cushion',
    slug: 'piped-linen-cushion-and-throw-duo',
    sku: 'XL-HOM-001',
    name: 'Piped Linen Cushion & Waffle Throw Set',
    departmentId: 'dept-home',
    subcategory: 'Personalised cushions',
    shortDescription: 'Ivory textured linen cushion cover with navy piping paired with a heavyweight navy waffle throw.',
    description:
      'Elevate living rooms and guest suites with balanced contrast. The structured 55 × 55 cm linen-blend cushion cover features tailored contrast piping and a concealed zip, paired with a generous deep-navy waffle cotton throw. Add optional corner monogram initials for housewarming gifting. Sample catalogue item.',
    price: 1180,
    orderMode: 'personalised_preorder',
    depositPercentage: 50,
    images: [STORE_IMAGES.homeLinen],
    colours: [
      { name: 'Ivory & Deep Navy', hex: '#17233C', fabricTone: 'light' },
      { name: 'Ivory & Muted Sage', hex: '#5E7866', fabricTone: 'light' },
    ],
    sizes: ['Cover + Throw (130 × 180 cm)', 'With Feather Inner + Throw'],
    personalisationEnabled: true,
    personalisationFields: [
      {
        key: 'initials',
        label: 'Family Surname or Initials',
        type: 'text',
        required: true,
        maxLength: 18,
        placeholder: 'e.g. The Dlamini Home or N.D.',
      },
      {
        key: 'thread_colour',
        label: 'Thread Colour',
        type: 'thread_colour',
        required: true,
        threadOptions: STANDARD_THREAD_COLOURS,
      },
      {
        key: 'placement',
        label: 'Personalisation Placement',
        type: 'select',
        required: true,
        options: ['Throw lower corner', 'Cushion centre subtle crest', 'Both pieces'],
      },
    ],
    leadTimeLabel: '8–12 working days (made to order)',
    availability: 'preorder',
    stockQuantity: 14,
    lowStockThreshold: 3,
    trackInventory: true,
    featured: true,
    bestSeller: false,
    isSample: true,
    monogramPreviewStyle: 'minimal',
  },
  {
    id: 'prod-pet-blanket-set',
    slug: 'quilted-pet-blanket-and-bandana-set',
    sku: 'XL-PET-001',
    name: 'Quilted Pet Blanket & Bandana Set',
    departmentId: 'dept-pets',
    subcategory: 'Personalised pet blankets',
    shortDescription: 'Machine-washable quilted cotton pet blanket with woven sage-stripe bandana.',
    description:
      'Thoughtfully tailored for sofa naps, car journeys, and morning walks. The diamond-quilted slate-navy cotton blanket resists everyday wear while blending effortlessly into neutral interiors. Includes a matching striped woven bandana embroidered with your pet’s name. Sample catalogue item.',
    price: 540,
    orderMode: 'personalised_preorder',
    depositPercentage: 50,
    images: [STORE_IMAGES.petKeepsake],
    colours: [
      { name: 'Slate Navy / Sage Stripe', hex: '#2B3A55', fabricTone: 'dark' },
      { name: 'Warm Stone / Navy Stripe', hex: '#C7C0B5', fabricTone: 'light' },
    ],
    sizes: ['Small/Medium (75 × 100 cm)', 'Large (100 × 135 cm)'],
    personalisationEnabled: true,
    personalisationFields: [
      {
        key: 'pet_name',
        label: "Pet's Name",
        type: 'text',
        required: true,
        maxLength: 14,
        placeholder: 'e.g. Milo',
      },
      {
        key: 'thread_colour',
        label: 'Thread Colour',
        type: 'thread_colour',
        required: true,
        threadOptions: STANDARD_THREAD_COLOURS,
      },
      {
        key: 'placement',
        label: 'Embroidery Placement',
        type: 'select',
        required: true,
        options: ['Blanket corner + bandana', 'Blanket corner only'],
      },
    ],
    leadTimeLabel: '7–10 working days (made to order)',
    availability: 'preorder',
    stockQuantity: 20,
    lowStockThreshold: 4,
    trackInventory: true,
    featured: true,
    bestSeller: true,
    isSample: true,
    monogramPreviewStyle: 'minimal',
  },
  {
    id: 'prod-heritage-guest-bundle',
    slug: 'signature-four-piece-monogram-towel-bundle',
    sku: 'XL-OCC-001',
    name: 'Signature 4-Piece Monogram Towel Bundle',
    departmentId: 'dept-occasions',
    subcategory: 'Personalised keepsakes',
    shortDescription: 'Two bath sheets and two hand towels bound in cotton twill ribbon for milestone gifting.',
    description:
      'Our flagship gifting bundle for weddings, Mother’s Day, Father’s Day, milestone birthdays, and executive housewarmings. Includes two 600gsm bath sheets and two matching hand towels in contrasting ivory and deep navy, monogrammed with a single crest or twin initials. Sample catalogue item.',
    price: 1420,
    orderMode: 'personalised_preorder',
    depositPercentage: 50,
    images: [STORE_IMAGES.heroLinen, STORE_IMAGES.couplesTowels],
    colours: [
      { name: 'Ivory & XL Navy Quartet', hex: '#17233C', fabricTone: 'light' },
      { name: 'All Crisp Ivory', hex: '#F6F4EF', fabricTone: 'light' },
    ],
    sizes: ['4-Piece Set (2 Bath + 2 Hand)'],
    personalisationEnabled: true,
    personalisationFields: [
      {
        key: 'monogram_initials',
        label: 'Crest Initials (1–3 letters)',
        type: 'text',
        required: true,
        maxLength: 5,
        placeholder: 'e.g. H.S.',
      },
      {
        key: 'thread_colour',
        label: 'Thread Colour',
        type: 'thread_colour',
        required: true,
        threadOptions: STANDARD_THREAD_COLOURS,
      },
      {
        key: 'gift_note',
        label: 'Gift Card Note (Optional)',
        type: 'textarea',
        required: false,
        maxLength: 160,
        placeholder: 'Optional handwritten-style note for the recipient.',
      },
    ],
    leadTimeLabel: '8–12 working days (made to order)',
    availability: 'preorder',
    stockQuantity: 15,
    lowStockThreshold: 3,
    trackInventory: false,
    featured: true,
    bestSeller: true,
    isSample: true,
    monogramPreviewStyle: 'laurel',
  },
  {
    id: 'prod-anniversary-bath-sheet',
    slug: 'single-personalised-egyptian-bath-sheet',
    sku: 'XL-CPL-002',
    name: 'Personalised Single Bath Sheet',
    departmentId: 'dept-couples',
    subcategory: 'Personalised bath towels',
    shortDescription: 'Individually embroidered 600gsm bath sheet tailored with your name and chosen thread tone.',
    description:
      'Build your own set or select a thoughtful standalone birthday present. Woven from absorbent 600gsm combed cotton with a neat woven dobby border and custom embroidery in your choice of placement. Sample catalogue item.',
    price: 480,
    orderMode: 'personalised_preorder',
    depositPercentage: 50,
    images: [STORE_IMAGES.couplesTowels],
    colours: [
      { name: 'XL Navy', hex: '#17233C', fabricTone: 'dark' },
      { name: 'Crisp White', hex: '#F7F6F3', fabricTone: 'light' },
    ],
    sizes: ['Bath Sheet (90 × 160 cm)'],
    personalisationEnabled: true,
    personalisationFields: [
      {
        key: 'name',
        label: 'Name or Initials',
        type: 'text',
        required: true,
        maxLength: 16,
        placeholder: 'e.g. Zanele',
      },
      {
        key: 'thread_colour',
        label: 'Thread Colour',
        type: 'thread_colour',
        required: true,
        threadOptions: STANDARD_THREAD_COLOURS,
      },
    ],
    leadTimeLabel: '7–10 working days (made to order)',
    availability: 'preorder',
    stockQuantity: 40,
    lowStockThreshold: 6,
    trackInventory: false,
    featured: false,
    bestSeller: false,
    isSample: true,
    monogramPreviewStyle: 'classic',
  },
  {
    id: 'prod-bridesmaid-robe',
    slug: 'bridesmaid-waffle-preparation-robe',
    sku: 'XL-WED-002',
    name: 'Bridesmaid Waffle Preparation Robe',
    departmentId: 'dept-weddings',
    subcategory: 'Bridesmaid gifts',
    shortDescription: 'Single cotton waffle morning robe with delicate sleeve or chest personalisation.',
    description:
      'Lightweight yet structured enough for wedding morning photographs and long-term weekend wear. Available individually so bridal parties can mix sizes and custom names with ease. Sample catalogue item.',
    price: 760,
    orderMode: 'personalised_preorder',
    depositPercentage: 50,
    images: [STORE_IMAGES.weddingRobes],
    colours: [
      { name: 'Soft Ivory', hex: '#F4EFE6', fabricTone: 'light' },
      { name: 'Slate Navy', hex: '#243559', fabricTone: 'dark' },
      { name: 'Muted Sage', hex: '#6B8472', fabricTone: 'neutral' },
    ],
    sizes: ['XS/S', 'S/M', 'M/L', 'L/XL'],
    personalisationEnabled: true,
    personalisationFields: [
      {
        key: 'first_name',
        label: 'First Name / Initials',
        type: 'text',
        required: true,
        maxLength: 16,
        placeholder: 'e.g. Kgomotso',
      },
      {
        key: 'thread_colour',
        label: 'Thread Colour',
        type: 'thread_colour',
        required: true,
        threadOptions: STANDARD_THREAD_COLOURS,
      },
    ],
    leadTimeLabel: '10–14 working days (made to order)',
    availability: 'preorder',
    stockQuantity: 24,
    lowStockThreshold: 5,
    trackInventory: false,
    featured: false,
    bestSeller: false,
    isSample: true,
    monogramPreviewStyle: 'script',
  },
  {
    id: 'prod-newborn-gift-box',
    slug: 'newborn-welcome-keepsake-bundle',
    sku: 'XL-BBY-002',
    name: 'Newborn Welcome Keepsake Bundle',
    departmentId: 'dept-baby',
    subcategory: 'Newborn gift sets',
    shortDescription: 'Embroidered cable-knit blanket paired with a natural beechwood teething ring and gift card.',
    description:
      'Everything needed for an understated, timeless arrival gift. Includes the organic cable-knit blanket with stitched corner personalisation, an untreated beechwood teething ring, and ribbon-tied keepsake presentation. Sample catalogue item.',
    price: 780,
    orderMode: 'personalised_preorder',
    depositPercentage: 50,
    images: [STORE_IMAGES.babyBlanket],
    colours: [{ name: 'Chalk Ivory / Sage', hex: '#F3EFE7', fabricTone: 'light' }],
    sizes: ['Newborn Gift Set'],
    personalisationEnabled: true,
    personalisationFields: [
      {
        key: 'baby_name',
        label: "Baby's Name",
        type: 'text',
        required: true,
        maxLength: 16,
        placeholder: 'e.g. Noah',
      },
      {
        key: 'thread_colour',
        label: 'Thread Colour',
        type: 'thread_colour',
        required: true,
        threadOptions: STANDARD_THREAD_COLOURS,
      },
      {
        key: 'short_message',
        label: 'Gift Card Message',
        type: 'textarea',
        required: false,
        maxLength: 150,
        placeholder: 'Welcome to the world…',
      },
    ],
    leadTimeLabel: '7–12 working days (made to order)',
    availability: 'preorder',
    stockQuantity: 16,
    lowStockThreshold: 4,
    trackInventory: false,
    featured: false,
    bestSeller: false,
    isSample: true,
    monogramPreviewStyle: 'script',
  },
  {
    id: 'prod-corporate-gift-suite',
    slug: 'bespoke-corporate-client-gift-suite',
    sku: 'XL-CRP-001',
    name: 'Bespoke Corporate & Client Gift Suite',
    departmentId: 'dept-corporate',
    subcategory: 'Branded gift sets',
    shortDescription: 'Custom logo embroidery and rigid presentation boxes for teams, launches, and client gifting (10+ units).',
    description:
      'Commission tailored executive linen, waffle throws, or guest towel boxes featuring subtle corporate monogramming or recipient names. Suitable for Johannesburg & Sandton corporate events, hospitality lodges, and year-end appreciation. Request a tailored quotation below — no online deposit charged until your artwork and quote are approved.',
    price: 0,
    orderMode: 'custom_quote',
    depositPercentage: 50,
    images: [STORE_IMAGES.weddingRobes, STORE_IMAGES.heroLinen],
    colours: [
      { name: 'XL Navy', hex: '#17233C', fabricTone: 'dark' },
      { name: 'Crisp Ivory', hex: '#F4F1EA', fabricTone: 'light' },
      { name: 'Custom Palette', hex: '#5E7866', fabricTone: 'neutral' },
    ],
    sizes: ['Minimum 10 Sets'],
    personalisationEnabled: false,
    personalisationFields: [],
    leadTimeLabel: '2–3 weeks after artwork sign-off',
    availability: 'available',
    stockQuantity: 0,
    lowStockThreshold: 0,
    trackInventory: false,
    featured: false,
    bestSeller: false,
    isSample: true,
    monogramPreviewStyle: 'none',
  },
  {
    id: 'prod-everyday-waffle-throw',
    slug: 'unbranded-navy-waffle-cotton-throw',
    sku: 'XL-EVD-001',
    name: 'Classic Navy Waffle Cotton Throw',
    departmentId: 'dept-everyday',
    subcategory: 'Practical home products',
    shortDescription: 'Ready-to-ship unpersonalised heavy waffle throw in signature deep navy cotton.',
    description:
      'A crisp, tactile everyday layer for bedrooms, lounges, and weekend travel. Available as a standard purchase (non-personalised) with faster dispatch when stock is on hand. Sample catalogue item — stock quantity tracked in Admin.',
    price: 620,
    orderMode: 'standard',
    depositPercentage: 100,
    images: [STORE_IMAGES.homeLinen],
    colours: [{ name: 'Deep Navy', hex: '#17233C', fabricTone: 'dark' }],
    sizes: ['Standard Throw (130 × 180 cm)'],
    personalisationEnabled: false,
    personalisationFields: [],
    leadTimeLabel: '2–5 working days (Gauteng)',
    availability: 'available',
    stockQuantity: 12,
    lowStockThreshold: 3,
    trackInventory: true,
    featured: false,
    bestSeller: false,
    isSample: true,
    monogramPreviewStyle: 'none',
  },
  {
    id: 'prod-everyday-pet-bandana',
    slug: 'woven-sage-stripe-pet-bandana',
    sku: 'XL-PET-002',
    name: 'Woven Sage Stripe Pet Bandana',
    departmentId: 'dept-everyday',
    subcategory: 'Lifestyle accessories',
    shortDescription: 'Breathable yarn-dyed cotton bandana in muted sage and warm ivory stripe.',
    description:
      'An easy everyday addition for small to large dogs. Double-layered woven cotton that slips neatly around collars without bulk. Ready for standard full-payment purchase. Sample catalogue item.',
    price: 220,
    orderMode: 'standard',
    depositPercentage: 100,
    images: [STORE_IMAGES.petKeepsake],
    colours: [{ name: 'Sage & Ivory Stripe', hex: '#6B8472', fabricTone: 'light' }],
    sizes: ['Small', 'Medium', 'Large'],
    personalisationEnabled: false,
    personalisationFields: [],
    leadTimeLabel: '2–5 working days (Gauteng)',
    availability: 'low_stock',
    stockQuantity: 3,
    lowStockThreshold: 4,
    trackInventory: true,
    featured: false,
    bestSeller: false,
    isSample: true,
    monogramPreviewStyle: 'none',
  },
];

export const DEFAULT_LEGAL_PAGES: LegalPage[] = [
  {
    id: 'terms',
    title: 'Terms & Conditions',
    subtitle: 'Ordering, seller disclosure, electronic transactions, deposits, delivery, and cancellation.',
    lastReviewed: 'Template v2 — owner and legal review required',
    content: `IMPORTANT: This is a practical South African template for an unincorporated sole proprietor trading as XL Media. It must be reviewed by the owner and a qualified South African legal practitioner before launch. Current seller details are shown live below from Admin → Settings.

1. WHO THE SELLER IS (ECTA SECTION 43 DISCLOSURE)
This website is operated by the legal seller identified in the live Seller & Contact Disclosure panel below (trading as XL Media). XL Media is an unincorporated sole proprietorship owned by a natural person; it is not a company or close corporation unless the registration details below are updated by the owner. The disclosure panel lists the proprietor's full legal name, physical business address, address for legal service, business telephone, email address, website, registration status (if any), VAT status (if any), and any accreditation or self-regulatory scheme membership.

2. ELECTRONIC TRANSACTIONS
By submitting an order on this website you are conducting an electronic transaction under the Electronic Communications and Transactions Act 25 of 2002 (ECTA). You should review your basket, quantities, personalisation, delivery method, delivery fee, deposit and total before clicking Place Order. An order is only accepted once the required EFT deposit has cleared and been verified by the store owner (or payment is otherwise verified). Placing an order creates a unique reference such as XL-000001.

3. PRICES, CURRENCY AND VAT
All prices are in South African Rand (ZAR) and include any applicable charges shown at checkout. Unless the store settings state that XL Media is VAT registered and show a VAT number, XL Media is not VAT registered and no VAT is added. Delivery fees and any free-delivery threshold are displayed before you place your order.

4. EFT DEPOSITS AND FINAL BALANCES
Personalised and made-to-order items require the deposit percentage displayed on the product page and at checkout (default 50%). Standard items may require full payment. The deposit forms part of the total purchase price and is not a separate fee or automatic penalty. Uploading a proof of payment notifies the store to inspect its bank account; it does not by itself confirm that funds have cleared. Remaining balances become payable as stated in the order confirmation and before handover/dispatch, unless the parties agree otherwise in writing. The banking details applicable to your order are the per-order snapshot shown on your order confirmation and tracking page; later store-wide changes do not alter your order snapshot.

5. DELIVERY AND COLLECTION TIMING (ECTA SECTION 46)
We deliver through courier partners and/or offer scheduled collection where enabled. Delivery options, addresses, fees and estimated timeframes are shown at checkout and in our Delivery & Collection Policy. Unless a specific delivery date has been agreed, we will deliver within a reasonable time after the contract is concluded (taking into account whether the item is made to order) and within the timeframe communicated for the item. If a delay occurs, we will notify you and offer a revised delivery date or other remedy required by law. Risk and ownership pass as provided by applicable law; please inspect your parcel on delivery.

6. YOUR RIGHT TO CANCEL UNDER ECTA SECTION 44
Where ECTA section 44 applies, you may cancel an electronic transaction without giving reasons within 7 days after the date on which you received the goods, or after the date on which the contract was concluded if services were supplied. To cancel, notify us in writing using the contact details below. We will refund amounts paid within 30 days of lawful cancellation, subject to the deductions permitted by ECTA section 44(5) for the direct cost of returning goods or any diminished value caused by handling beyond what is reasonable.
Some transactions are excluded from the ECTA cooling-off right under section 44(4). These include goods made to the consumer's specifications or clearly personalised, audio/video recordings or computer software unsealed by the consumer, newspapers/periodicals, and certain services. Whether an item is excluded is assessed for that specific item; being personalised does not automatically remove your Consumer Protection Act rights, and we do not apply a blanket "no returns on personalised goods" rule. Nothing here limits mandatory rights under the Consumer Protection Act or any other law.

7. YOUR RIGHTS TO SAFE, GOOD-QUALITY GOODS (CPA SECTIONS 55–56)
The Consumer Protection Act 68 of 2008 applies where you deal with us as a consumer. Goods must be reasonably suitable for their purpose, of good quality, in good working order, free from defects, and comply with the order description. If goods fail these standards, you may within 6 months of delivery return them to us at our cost and choose, subject to the CPA, a repair, replacement, or refund. We do not require you to waive these rights. Nothing in these terms excludes or limits liability that cannot lawfully be excluded.

8. RETURNS, CANCELLATIONS, DEPOSITS AND REFUNDS
Our Returns & Refunds Policy explains the separate rules for standard items, personalised/made-to-order items, defective goods, cancellation before production, and refunds. Deposits are not automatically forfeited: if you cancel, we may deduct only reasonable, actually incurred and verifiable costs (for example non-refundable supplier or embroidery costs already committed after you placed the order), and any deposit balance is refunded. Approved refunds are paid via EFT to a bank account nominated by you, within a reasonable time and no later than any period required by law. Statutory rights are not reduced by these commercial terms.

9. PERSONALISATION ERRORS
You are responsible for checking spelling, names, dates, colours, sizes and placement before submitting your order. Please contact us immediately if you spot an error; we can correct it only if production or supplier procurement has not started. This does not limit your remedies if the item supplied is defective or does not match the order you placed.

10. COMPLAINTS, GOVERNING LAW AND CONTACT
These terms are governed by the laws of the Republic of South Africa. Please contact us first using the live contact details below so we can try to resolve any concern. You retain any right to approach the Consumer Goods and Services Ombud, the Consumer Commission, a court, or the Information Regulator (for privacy matters) where applicable. Have these terms reviewed by a qualified South African attorney before launch.`,
  },
  {
    id: 'privacy',
    title: 'Privacy Policy',
    subtitle: 'How XL Media collects, uses, stores, shares and protects personal information.',
    lastReviewed: 'Template v2 — owner and legal review required',
    content: `1. SCOPE AND RESPONSIBLE PARTY
This Privacy Policy explains how XL Media, an unincorporated sole proprietorship operated by the legal seller shown in the live disclosure panel below, processes personal information in accordance with the Protection of Personal Information Act 4 of 2013 (POPIA). The responsible party and Information Officer details are maintained in Admin → Settings and disclosed below. Please read this together with our POPIA Information Notice.

2. INFORMATION WE COLLECT
When you browse, create an order, request a quote, or subscribe to updates we may collect: your name, email address, mobile/telephone number, delivery or collection details, order and personalisation content (including names, dates, messages and thread/colour choices), correspondence with us, proof-of-payment documents you upload, and technical information needed to operate and secure the website (such as IP address, device/browser type and request logs). We do not collect or store payment card numbers on this website. EFT payment happens through your own bank.

3. WHY WE PROCESS INFORMATION AND LAWFUL BASIS
We process information to: respond to enquiries and quotations; create, price, personalise, invoice and deliver orders; verify EFT payments and manage deposits/balances/refunds; communicate order updates; maintain accounting and tax records (including records that must be kept for tax purposes); prevent fraud, abuse and security incidents; and send occasional newsletter updates only where you have opted in separately. Depending on the context, processing is necessary to take steps at your request or perform our contract with you (POPIA section 11(1)(b)), required by law such as tax record-keeping (section 11(1)(c)), or based on your consent for optional marketing (section 11(1)(a) and section 69). You may withdraw marketing consent at any time without affecting your order. Our newsletter consent box is separate, unticked by default, and not required at checkout. We record the consent date, status and source, identify XL Media as the sender in marketing emails, and include an unsubscribe link in every marketing email; unsubscribing adds the address to a suppression list so it is not re-added automatically.

4. OPERATORS AND THIRD PARTIES
We do not sell or rent your personal information. We use service providers ("operators") to run the store: Google (Firebase Authentication, Firestore database, hosting/identity services and Google Fonts) and Render (cloud application hosting). Courier and delivery partners receive only the delivery information needed to deliver your parcel. Banks and payment providers process payments you initiate. Our website hosting and database providers may process information on infrastructure that is located inside or outside South Africa. Where personal information is transferred across borders, we require appropriate safeguards as contemplated by POPIA section 72 (for example contractual confidentiality and security obligations, standard contractual clauses, or another lawful basis), and we do not represent that any specific country or region applies unless the owner has confirmed it in writing. Operators are required to process information only on our instructions and with appropriate security safeguards.

5. RETENTION
We keep personal information only for as long as necessary for the purposes above or as required by law. Order, invoice and payment records are generally retained for at least five (5) years for South African tax and accounting purposes (Tax Administration Act / SARS record-keeping requirements) and for the defence of legal claims. Proof-of-payment files are retained with the related order for the same period unless deleted earlier where lawful. Newsletter details are kept until you unsubscribe; after unsubscribe we keep a suppression record so we do not contact you again. Quote requests are kept only as long as needed to handle your enquiry. When information is no longer needed we delete it or de-identify it securely, subject to mandatory retention laws.

6. SECURITY SAFEGUARDS
We use reasonable technical and organisational measures to protect personal information, including access controls, authenticated administrator access, encryption in transit, restricted database rules, separation of public and private data, and limiting proof-document access to authorised administrators. No system is perfectly secure; if a security compromise occurs we follow the POPIA section 22 procedure described in our POPIA Information Notice.

7. YOUR RIGHTS
Under POPIA you may request access to the personal information we hold about you, request correction or deletion, object to processing, withdraw consent (including marketing consent), and complain to the Information Regulator. We may need to verify your identity before responding. Some records must be retained by law even after a deletion request; we will explain what was retained and why. Use the contact and Information Officer details in the live disclosure panel below.

8. CHILDREN
Our store is not intended for children to transact without the assistance of a parent or guardian. If you are under 18, please use this store only with the involvement of a parent or guardian.

9. CHANGES
We may update this policy to reflect changes in the law or our operations. The current version is published on this page with its review label. Historical orders keep the policy version accepted at the time of purchase.`,
  },
  {
    id: 'popia',
    title: 'POPIA Information Notice',
    subtitle: 'Purpose, lawful basis, operators, cross-border processing, retention, rights and section 22 procedure.',
    lastReviewed: 'Template v2 — owner and legal review required',
    content: `1. RESPONSIBLE PARTY AND INFORMATION OFFICER
The responsible party is the legal seller of XL Media identified in the live disclosure panel below. The Information Officer contact details are maintained in Admin → Settings and shown below. Where no separate Information Officer has been appointed, the proprietor acts as Information Officer. Our Information Officer is registered with the Information Regulator where required; the owner must confirm registration details before launch.

2. WHAT WE PROCESS AND WHY
- Order and fulfilment information (identity, contact details, delivery address, order items, personalisation text and options): processed to conclude and perform your purchase contract, to personalise and deliver goods, and to handle payment verification, returns and support. Lawful basis: POPIA section 11(1)(b) (contract) and section 11(1)(c) where record-keeping is required by law.
- EFT payment proof documents: processed to reconcile your deposit or balance against our bank account. Lawful basis: contract and legitimate fraud-prevention/record-keeping interests. Payment cards are not collected on this website.
- Accounting, tax and transaction records: retained and processed to comply with South African tax and company/consumer record-keeping laws (including SARS five-year record-keeping requirements). Lawful basis: section 11(1)(c) (legal obligation).
- Quote requests and enquiries: processed to respond to your request and prepare a quotation. Lawful basis: steps at your request / contract.
- Newsletter and seasonal updates: processed only if you give separate, explicit, opt-in consent (POPIA section 11(1)(a) and section 69). We do not bundle or pre-tick marketing consent, and no marketing consent is required to place an order. We record the date, status and source of consent. Every marketing email identifies XL Media as the sender and includes a clear unsubscribe link; you can also unsubscribe using the unsubscribe page or link. Unsubscribing withdraws consent and adds your address to a suppression list so it is not re-added automatically. Order, payment and delivery messages are transactional and are not marketing.
- Security and diagnostics: limited technical data (such as IP address and request timing) is processed to protect the website, prevent abuse and troubleshoot failures. Lawful basis: legitimate interest / legal obligation to secure personal information.

3. OPERATORS AND RECIPIENTS
We use the following operators: Google (Firebase Authentication, Cloud Firestore and Google Fonts) and Render (application hosting). Courier partners receive delivery details needed to deliver your parcel. Banks receive payments you initiate. We require operators to safeguard personal information and process it only on our instructions. We do not sell personal information.

4. CROSS-BORDER PROCESSING
Some operators (for example Google/Firebase and Render) may process or store information on servers outside South Africa. We do not invent or guarantee a specific server location. Where personal information is transferred outside South Africa, we will comply with POPIA section 72 by ensuring the recipient is subject to a law, binding corporate rules or binding agreement providing an adequate level of protection, or by using another section 72 basis such as contractual safeguards, consent or necessity for contract performance. The owner must confirm current operator data-location and contractual terms before launch.

5. RETENTION
Order and tax records are retained for at least five (5) years as required by South African tax law and thereafter only as needed for legal claims. Proof-of-payment documents are retained with the order for the same period. Newsletter information is retained while you remain subscribed; after unsubscribe we retain only a suppression record (email hash/address and date) to honour your opt-out. Enquiry/quote records are deleted or de-identified when no longer needed, unless a contract or legal obligation requires retention. Backups containing personal information are access-controlled and retained only for a limited recovery period.

6. YOUR RIGHTS (POPIA SECTIONS 23–24 AND RELATED RIGHTS)
You have the right to be notified when information is collected, to request access to the personal information we hold, to request correction or deletion of inaccurate or excessive information, to object to processing based on legitimate interests, to withdraw consent for marketing at any time, not to be subjected to decisions based solely on automated processing that significantly affect you, and to lodge a complaint with the Information Regulator. Requests should be directed to the Information Officer using the contact details below. We may ask for proof of identity. A reasonable fee may be charged for access requests where permitted by law (see our PAIA Manual).

7. SECURITY COMPROMISE PROCEDURE (POPIA SECTION 22)
If there are reasonable grounds to believe that personal information has been accessed or acquired by an unauthorised person, we will: (a) contain and investigate the incident and preserve evidence; (b) notify the Information Regulator as soon as reasonably possible after discovery, in writing, describing the possible consequences, the measures we intend to take to address it, and the measures you can take to mitigate adverse effects; and (c) notify affected data subjects as soon as reasonably possible in writing (by email, SMS, website notice or other effective means), describing the possible consequences, our remedial measures and your recommended protective steps. Where an operator detects a compromise, it must notify us immediately so we can meet these obligations. We will keep records of the incident and remediation.

8. INFORMATION REGULATOR
Complaints may be submitted to the Information Regulator (South Africa). Live contact details are published by the Regulator: see the live disclosure panel below for the link/contact currently displayed by the store.`,
  },
  {
    id: 'delivery',
    title: 'Delivery & Collection Policy',
    subtitle: 'Delivery timing, charges, addresses, collection and risk.',
    lastReviewed: 'Template v2 — owner and legal review required',
    content: `1. SERVICE AREA AND ADDRESSES
XL Media is based in Gauteng, South Africa and delivers through courier partners across South Africa where arrangements are available. Our physical business address, legal service address, collection address (if collection is enabled) and optional courier/returns address are maintained in Admin → Settings and shown in the live disclosure panel below. Do not send returns to any address without first contacting us for return instructions.

2. DELIVERY TIMING (ECTA SECTION 46)
Estimated lead times are shown on each product page and again at checkout and in your order confirmation. In-stock standard items are typically dispatched within 2–5 working days after payment verification. Personalised/made-to-order items typically require 7–14 working days after deposit verification to prepare, plus courier transit time. Supplier or courier delays can occur. If we cannot deliver within the communicated timeframe or a reasonable time, we will notify you and offer a revised date or an appropriate alternative/refund required by law.

3. DELIVERY CHARGES
The delivery fee (or free-delivery threshold) is calculated and displayed at checkout before you submit your order. The fee for your order is fixed on the order confirmation. If we agree to a special delivery arrangement, any extra charge will be confirmed with you before dispatch.

4. SCHEDULED COLLECTION
Where collection is enabled, you may select scheduled collection at checkout for eligible items at no courier charge. Collection is by appointment once your order is ready and any outstanding balance has cleared and been verified. Please bring your order number and collection confirmation. Collection address and instructions are shown on your confirmation/tracking page and below.

5. DISPATCH, DELAYS AND RISK
Orders are dispatched only after any required payment has been verified. Please ensure your delivery address, contact number and access instructions are correct. Risk passes as provided by the Consumer Protection Act and applicable law; please inspect goods on delivery and report damage or shortages promptly so we can assist. We are not responsible for delays caused by events beyond our reasonable control, but we will communicate promptly and honour your statutory rights.`,
  },
  {
    id: 'returns',
    title: 'Returns & Refunds Policy',
    subtitle: 'Your ECTA cooling-off right, CPA defective-goods remedies, cancellations, deposits and refunds.',
    lastReviewed: 'Template v2 — owner and legal review required',
    content: `IMPORTANT: This policy is a template for owner and legal review. It does not take away any right you have under the Consumer Protection Act 68 of 2008 (CPA), the Electronic Communications and Transactions Act 25 of 2002 (ECTA), or any other law.

1. DEFECTIVE OR INCORRECT GOODS (CPA SECTIONS 55–56)
We stand behind the quality of our products. Goods must be reasonably suitable for their purpose, of good quality, in good working order and free from defects, and must match the order description, colour, size and personalisation you submitted. If an item is defective, damaged on arrival, or does not match your order, please contact us within a reasonable time (and within 6 months of delivery for CPA section 55–56 claims) with your order number, photographs and a description. At your choice, subject to the CPA, we will repair the item, replace it, or refund the price paid. We bear the reasonable cost of returning defective goods. This right applies to personalised items too where they are defective or do not match your approved order.

2. YOUR ECTA SECTION 44 COOLING-OFF RIGHT
Where ECTA section 44 applies, you may cancel an electronic transaction without giving reasons within 7 days after receiving the goods (or concluding the contract for services). Notify us in writing (email is sufficient) with your order number. We will refund amounts paid within 30 days of lawful cancellation, subject to permitted deductions for the direct cost of returning goods or diminished value from unreasonable handling. Section 44(4) excludes certain goods and services, including goods made to your specifications or clearly personalised, and sealed audio/video/software once unsealed. We assess any exclusion for the specific item. Personalisation is not used as a blanket reason to refuse a lawful cancellation or any statutory remedy.

3. STANDARD (NON-PERSONALISED) ITEMS — CHANGE OF MIND
If you change your mind about an unused, unwashed standard item in its original packaging, contact us within a reasonable period (and within 7 days of delivery where ECTA cooling-off applies) to arrange a return. Return courier costs for change-of-mind returns are for your account unless the law says otherwise. Once the item is received and inspected, we will refund the purchase price (excluding original delivery cost where permitted by law) via EFT. We may decline a return where the item has been used, damaged or altered.

4. PERSONALISED AND MADE-TO-ORDER ITEMS
Personalised items are made or embroidered specifically for you. Before production begins, you may contact us to correct details or cancel. After production or supplier procurement begins, a change-of-mind cancellation may not be possible or may attract reasonable, actually incurred and verifiable costs (for example non-refundable supplier or embroidery costs already committed). We will explain any deduction before finalising. A deposit is not automatically forfeited: any balance not used to cover reasonable incurred costs is refunded. This does not affect your rights for defective/incorrect goods or any mandatory ECTA/CPA right.

5. CANCELLATIONS AND REFUNDS
To cancel or request a refund, email us using the contact details below with your order number and reason. We will confirm the cancellation and calculate any refund or lawful deduction in writing. Approved refunds are processed via EFT to a bank account nominated by you within a reasonable time and no later than any period required by law (for ECTA cooling-off cancellations, within 30 days). Refunds may take a few banking days to reflect. We do not refund amounts that are lawfully required to be retained or where a deduction is permitted, and we will tell you the reason.

6. HOW TO CONTACT US
Use the live support email, telephone and addresses shown in the disclosure panel below. Please include your XL order number in all correspondence. If we cannot resolve a complaint, you may approach the Consumer Goods and Services Ombud, the National Consumer Commission, a court, or the Information Regulator for privacy matters.`,
  },
  {
    id: 'personalised-conditions',
    title: 'Personalised Order Conditions',
    subtitle: 'Spelling, previews, changes after checkout and deposit terms.',
    lastReviewed: 'Template v2 — owner and legal review required',
    content: `1. CHECK YOUR DETAILS BEFORE PLACING YOUR ORDER
Personalisation is produced exactly as submitted on your order confirmation. Please double-check every spelling, name, date, message, size, colour and placement before completing checkout. You will be asked to confirm that you have reviewed these details.

2. PREVIEWS AND HANDMADE VARIATION
On-screen monogram previews illustrate layout and proportion only. Slight variation in thread sheen, embroidery stitch direction, cotton weave texture, screen colour calibration and product dimensions is normal for personalised textiles and is not a defect. We will however ensure the item matches your selected product and order description.

3. CHANGES AFTER CHECKOUT
If you notice a mistake, contact us immediately quoting your XL order number. We will try to make changes before production or supplier procurement begins, but cannot guarantee changes after that point. Any additional cost will be confirmed with you first. Nothing in this section limits your CPA section 55–56 rights for defective or incorrectly supplied goods.

4. DEPOSIT TERMS
Made-to-order and personalised items require the deposit shown on the product page and at checkout (default 50%). The deposit is part of the purchase price. Production or supplier procurement begins only after the deposit reflects in our bank account and is verified by the store owner. Remaining balances are due when notified and before dispatch/collection unless agreed otherwise. Deposits are not automatically forfeited; cancellation and refund rules are set out in our Returns & Refunds Policy and Terms & Conditions.

5. EFT PAYMENT VERIFICATION
Uploading proof of payment helps us identify your transfer, but payment is only confirmed once verified against our bank account. The banking details for your order are the snapshot shown on your order confirmation; do not pay into any other account without confirming with us using the contact details below.`,
  },
  {
    id: 'contact',
    title: 'Contact & Seller Information',
    subtitle: 'Live ECTA seller disclosure, support contacts, addresses and information officer.',
    lastReviewed: 'Template v2 — owner and legal review required',
    content: `Trading Identity: XL Media
Legal Structure: Unincorporated sole proprietorship operated by the legal seller shown in the live disclosure panel below.
Operating Region: Johannesburg, Sandton & Greater Gauteng, South Africa

The live disclosure panel below is automatically synchronised from Admin → Settings and contains the proprietor's legal name, physical business address, legal service address, collection address (if enabled), optional courier/returns address, business telephone, contact email, website, registration status, VAT status and accreditation details. The Information Officer details for POPIA/PAIA are also shown there.

For order support, include your unique order reference (e.g. XL-000001) so we can assist promptly. For bulk corporate, wedding party or hospitality enquiries (10+ units), use the Corporate & Custom Orders quotation request on the product page.

If you need to send a legal notice or exercisable POPIA/PAIA request, use the legal service address and Information Officer email shown below.`,
  },
  {
    id: 'paia',
    title: 'PAIA Manual (Private Body)',
    subtitle: 'Promotion of Access to Information Act 2 of 2000 — voluntary private-body manual template.',
    lastReviewed: 'Template v2 — owner and legal review required',
    content: `IMPORTANT: This is a template private-body manual under the Promotion of Access to Information Act 2 of 2000 (PAIA). The owner must complete the live details, confirm current Information Regulator requirements and have a qualified South African legal practitioner review it before launch. Live details are automatically shown in the disclosure panel below and in the downloadable manual.

1. INTRODUCTION AND PURPOSE
This manual describes the records held by the private body trading as XL Media and explains how a requester may request access to records under PAIA. It applies to the private body identified in the live disclosure panel below.

2. CONTACT DETAILS OF THE INFORMATION OFFICER
The Information Officer is the proprietor or the person designated in Admin → Settings. The live name, email, telephone, physical business address and legal service address are shown in the disclosure panel below and are updated when the owner edits Store Settings.

3. GUIDE BY THE INFORMATION REGULATOR
The Information Regulator publishes a guide (including in accessible formats) on how to use PAIA to obtain access to records. Requesters may obtain the guide from the Information Regulator (South Africa) at https://inforeg.org.za or using the contact details displayed by the store.

4. RECORDS AVAILABLE WITHOUT A PAIA REQUEST
The storefront publicly displays products, departments, published policies and live seller/contact disclosures. Information available on the website does not require a PAIA request. A person's own personal information may be requested under POPIA.

5. CATEGORIES OF RECORDS HELD
Subject to lawful limitations, XL Media may hold: company/sole proprietor registration and identity records; accounting, tax and banking records; supplier and procurement records; customer orders, invoices, payment verifications, delivery records and correspondence; proof-of-payment files; product and catalogue records; POPIA and PAIA compliance records; insurance, contractual and legal records; and website/security logs.

6. HOW TO REQUEST ACCESS — PAIA REQUEST PROCEDURE
A requester must use the prescribed PAIA request form (Form 2 for a private body, available from the Information Regulator) and submit it to the Information Officer at the email or address shown below. The request must provide sufficient detail to identify the record and the requester, identify the right the requester seeks to exercise or protect, specify the form of access required, state the requester's postal/email address and telephone number, and include proof of identity or authority where applicable.
The Information Officer may require the prescribed request fee (and, where applicable, an access fee) before processing. Fees are determined in terms of PAIA and the PAIA regulations. The requester will be notified of the decision within 30 days, or within an extended period where permitted by PAIA. If access is refused, the notification will state the reasons and the requester's remedies, including internal appeal or court application where applicable.

7. GROUNDS FOR REFUSAL
Access may be refused or limited where PAIA permits or requires it, including to protect another person's privacy, commercial confidential information, legal professional privilege, safety, law enforcement, or where a record does not exist. Where a record contains severable information, access may be granted to the remainder with the protected parts redacted.

8. REMEDIES AND COMPLAINTS
A requester dissatisfied with a decision may lodge an internal appeal or application to court where PAIA provides, or complain to the Information Regulator. Privacy complaints under POPIA may be lodged with the Information Regulator at the contact details published by the Regulator.

9. AVAILABILITY OF THE MANUAL
This manual is published on the XL Media website and is available for download as a text document from the PAIA page. A copy may also be requested from the Information Officer. The owner must review and update this manual as required by PAIA and the Information Regulator's guidance.`,
  },
  {
    id: 'eft-payment',
    title: 'EFT & Payment Information',
    subtitle: 'Electronic payment disclosures, deposits, verification, security and refunds.',
    lastReviewed: 'Draft template — owner, banking and legal review required',
    content: `IMPORTANT: This is an editable draft payment policy template for a South African online store using manual EFT. It must be reviewed by the owner and a qualified South African legal practitioner before launch. Nothing in this draft removes rights you cannot lawfully waive under the Consumer Protection Act 68 of 2008 (CPA), the Electronic Communications and Transactions Act 25 of 2002 (ECTA) or any other applicable law.

1. PAYMENT METHOD AND DISCLOSURES (ECTA SECTIONS 43–46)
The website identifies the seller, physical business address, legal service address, contact details and payment process in the live disclosure panel. The active payment method is electronic funds transfer (EFT) into the bank account displayed in Admin → Settings and captured on each order confirmation. Payment instructions, the amount due and the order reference are presented before the customer commits to the transaction. A customer may withdraw from an electronic transaction where a right of cooling-off applies under ECTA section 44 and the CPA, subject to the lawful exceptions and conditions in those laws; the Returns & Refunds Policy explains how to exercise those rights.

2. DEPOSITS AND BALANCES
Personalised, made-to-order and pre-order items show the required deposit (default 50%) on the product page and at checkout. The deposit forms part of the purchase price. The remaining balance is due when notified and must be verified before dispatch or collection unless another written arrangement is agreed. A deposit is not automatically forfeited; cancellation, refund, set-off or reasonable administration charges are handled under the Terms & Conditions, Returns & Refunds Policy and applicable law.

3. HOW PAYMENT IS VERIFIED
Use your exact order number (for example XL-000001) as the EFT reference. After paying, upload proof of payment on your order confirmation or tracking page. Uploading proof does not by itself confirm payment: an order moves to a verification status and a person authorised by the store owner checks that cleared funds have reflected in the store's bank account. Only the store owner or an authorised administrator can mark a payment as confirmed. Always use the banking snapshot shown on your own order confirmation and verify any change directly with the store using the published contact details before paying.

4. FAILED, LATE OR INCORRECT PAYMENTS
If a payment is unpaid, late, reversed, duplicated or paid with the wrong reference, contact the store promptly with your order number and proof of payment. We will investigate and may request additional information to match the payment. Where a duplicate or incorrect payment is verified, we will discuss a correction or refund in accordance with applicable law. We do not claim that any payment is irreversible or that all refunds are excluded.

5. SECURITY AND FRAUD PREVENTION
Never send your banking password, one-time PIN, card PIN or full bank login details to anyone claiming to represent the store. Legitimate EFT payment requires only the published account details and your order reference. Report suspicious payment requests, altered banking details or unexpected messages immediately using the security contact published in the live privacy disclosure panel and the support channels below. We may delay dispatch or verification where we reasonably suspect fraud, money laundering or an unauthorised transaction, and will communicate the reason and next steps.

6. RECEIPTS, RECORDS AND DISPUTES
Order confirmations, payment records and verification notes are retained to administer the order, meet tax and accounting obligations and resolve disputes in accordance with the retention information published in the live privacy disclosure panel. If you dispute a payment or charge, contact us first with your order number so we can investigate; you also retain any rights you may have under the CPA, ECTA, your bank's dispute process or applicable law.`,
  },
  {
    id: 'complaints',
    title: 'Customer Complaints & Contact',
    subtitle: 'How to raise a complaint, expected response steps, escalation and regulator contacts.',
    lastReviewed: 'Draft template — owner and legal review required',
    content: `IMPORTANT: This is an editable draft complaints procedure template for a South African online store. It must be reviewed by the owner and a qualified South African legal practitioner before launch. It is intended to align with the Consumer Protection Act 68 of 2008 (CPA), the Electronic Communications and Transactions Act 25 of 2002 (ECTA), the Protection of Personal Information Act 4 of 2013 (POPIA) and guidance published by the Information Regulator and the National Consumer Commission. It does not limit any statutory right or create a claim that the store is a member of a dispute-resolution scheme unless the owner has actually joined one and disclosed it.

1. HOW TO LODGE A COMPLAINT
Please contact us using the support email, telephone number and support hours shown in the live disclosure panel below, quoting your order number (for example XL-000001) and a clear description of the issue. You may also use the privacy contact and request method shown below for complaints about personal information. Include photographs or other evidence where useful, but do not send passwords, one-time PINs or unnecessary sensitive information.

2. WHAT HAPPENS NEXT
We aim to acknowledge complaints within a reasonable period during support hours, investigate fairly and keep you informed of progress. We may ask for information needed to identify the order, verify your identity or understand the problem. Target timelines are set out by the owner in the live operational details and may be adjusted where more information is needed or where a law sets a specific period. A complaint about defective or incorrectly supplied goods is also handled under the Returns & Refunds Policy and CPA sections 55–56, and a privacy complaint is also handled under the POPIA notice below.

3. INTERNAL ESCALATION
If you are not satisfied with the first response, ask for the matter to be escalated to the owner or Information Officer as appropriate using the live contact details below. We will explain the next step, identify the person handling the matter and record the outcome. We will not require you to waive any legal rights as a condition of lodging or escalating a complaint.

4. EXTERNAL REGULATORS AND REMEDIES
Depending on the nature of the complaint, you may also contact:
- The National Consumer Commission (NCC) or another consumer protection body established under the CPA, using the contact details published by the NCC.
- The Consumer Goods and Services Ombud (CGSO) only if the store has joined that scheme and the owner has updated the live disclosure panel to say so; no membership is claimed by default.
- The Information Regulator (South Africa) for complaints about the processing of personal information or PAIA/POPIA rights, using the contact details at https://inforeg.org.za or the live contact panel.
- A court or other forum where the law provides a remedy.
Nothing in this procedure prevents you from approaching a regulator or court where the law allows it.`,
  },
];

export const DEFAULT_EMAIL_TEMPLATES: EmailTemplate[] = [
  {
    id: 'order_received',
    name: 'Order Received',
    triggerStatus: 'Awaiting Deposit',
    subject: 'XL Media — Order {{orderNumber}} received (Awaiting Deposit)',
    body: `Dear {{customerName}},

Thank you for your order with XL Media. We have reserved your order request under reference {{orderNumber}}.

Order Summary:
{{itemsSummary}}

Subtotal: {{subtotal}}
Delivery: {{deliveryFee}}
Total Order Value: {{total}}
Required Deposit Now: {{depositRequired}}
Remaining Balance (payable when ready): {{balanceRemaining}}

To begin processing your order, please make an EFT payment of {{depositRequired}} using the reference {{orderNumber}}:
Bank: {{bankName}}
Account Holder: {{accountHolder}}
Account Type: {{accountType}}
Account Number: {{accountNumber}}
Branch Code: {{branchCode}}

You can track your order or upload your proof of payment anytime using your order number ({{orderNumber}}) and this email address.

Warm regards,
XL Media`,
    whatsappBody: `Hi {{customerName}}, thank you for ordering with XL Media! Your order {{orderNumber}} has been received. Required EFT deposit: {{depositRequired}} (Ref: {{orderNumber}}). Remaining balance when ready: {{balanceRemaining}}. We will begin production once your deposit reflects in our bank account.`,
  },
  {
    id: 'deposit_instructions',
    name: 'Deposit Instructions Reminder',
    triggerStatus: 'Awaiting Deposit',
    subject: 'XL Media — EFT Deposit Instructions for Order {{orderNumber}}',
    body: `Dear {{customerName}},

This is a friendly reminder of the EFT deposit details for your XL Media order {{orderNumber}}.

Amount Due Now: {{depositRequired}}
Payment Reference: {{orderNumber}}
Bank: {{bankName}}
Account Holder: {{accountHolder}}
Account Number: {{accountNumber}}
Branch Code: {{branchCode}}

Please note that uploading a proof of payment helps us locate your transfer faster, and production begins once funds reflect and are verified in our bank account.

Warm regards,
XL Media`,
    whatsappBody: `Hi {{customerName}}, friendly reminder of EFT details for XL Media order {{orderNumber}}: Deposit due {{depositRequired}}, Ref {{orderNumber}}, Bank: {{bankName}}, Acc: {{accountNumber}}, Branch: {{branchCode}}.`,
  },
  {
    id: 'deposit_confirmed',
    name: 'Deposit Received & Confirmed',
    triggerStatus: 'Deposit Confirmed',
    subject: 'XL Media — Deposit Confirmed for Order {{orderNumber}}',
    body: `Dear {{customerName}},

Good news — we have verified receipt of your deposit in our bank account for order {{orderNumber}}.

Amount Paid to Date: {{amountPaid}}
Remaining Balance: {{balanceRemaining}}
Estimated Completion: {{estimatedCompletion}}

Your order is now queued for preparation and supplier ordering. We will keep you updated at each milestone.

Warm regards,
XL Media`,
    whatsappBody: `Hi {{customerName}}, great news! Your deposit for XL Media order {{orderNumber}} has been verified (Paid: {{amountPaid}} | Balance: {{balanceRemaining}}). Your order is now moving forward.`,
  },
  {
    id: 'supplier_order_placed',
    name: 'Supplier Order Placed',
    triggerStatus: 'Ordered from Supplier',
    subject: 'XL Media — Order {{orderNumber}} Placed into Production',
    body: `Dear {{customerName}},

Your XL Media order {{orderNumber}} has been placed with our supplier/embroidery studio with your confirmed personalisation details.

Estimated Completion: {{estimatedCompletion}}

We will notify you as soon as your pieces are in transit to our Johannesburg studio for quality inspection.

Warm regards,
XL Media`,
    whatsappBody: `Hi {{customerName}}, update on XL Media order {{orderNumber}}: your items have been ordered and queued for personalisation. Estimated completion: {{estimatedCompletion}}.`,
  },
  {
    id: 'order_in_transit',
    name: 'Order In Transit to Store',
    triggerStatus: 'In Transit',
    subject: 'XL Media — Order {{orderNumber}} is In Transit to Us',
    body: `Dear {{customerName}},

Your personalised items for order {{orderNumber}} are currently in transit to our store for final quality inspection and gift packaging.

You can check live progress anytime on our Order Tracking page.

Warm regards,
XL Media`,
    whatsappBody: `Hi {{customerName}}, XL Media order {{orderNumber}} is now in transit to us for quality inspection and packing. We will message you once it arrives!`,
  },
  {
    id: 'order_ready',
    name: 'Order Ready for Collection / Dispatch',
    triggerStatus: 'Ready for Collection/Dispatch',
    subject: 'XL Media — Order {{orderNumber}} is Ready',
    body: `Dear {{customerName}},

Your order {{orderNumber}} has passed our quality check and is beautifully packed and ready for {{fulfillmentMethod}}.

Current Balance Remaining: {{balanceRemaining}}

If a balance remains, please settle it via EFT so we can release your parcel promptly. If already paid in full, we will confirm your dispatch or collection slot shortly.

Warm regards,
XL Media`,
    whatsappBody: `Hi {{customerName}}, your XL Media order {{orderNumber}} is inspected, packed, and ready for {{fulfillmentMethod}}! Balance remaining: {{balanceRemaining}}.`,
  },
  {
    id: 'balance_requested',
    name: 'Balance Payment Requested',
    triggerStatus: 'Balance Due',
    subject: 'XL Media — Final Balance Request for Order {{orderNumber}}',
    body: `Dear {{customerName}},

Your XL Media order {{orderNumber}} is ready! Please settle the remaining balance via EFT so we can arrange {{fulfillmentMethod}}.

Total Order Value: {{total}}
Previously Verified Payments: {{amountPaid}}
Outstanding Balance Due: {{balanceRemaining}}
Payment Reference: {{orderNumber}}

Bank: {{bankName}}
Account Holder: {{accountHolder}}
Account Type: {{accountType}}
Account Number: {{accountNumber}}
Branch Code: {{branchCode}}

You may upload your balance proof of payment on our Order Tracking page using order number {{orderNumber}}.

Warm regards,
XL Media`,
    whatsappBody: `Hi {{customerName}}, your XL Media order {{orderNumber}} is ready! Outstanding balance due: {{balanceRemaining}} (Ref: {{orderNumber}}). Once verified in our bank account we will arrange {{fulfillmentMethod}}.`,
  },
  {
    id: 'payment_received',
    name: 'Additional / Final Payment Received',
    triggerStatus: 'Paid in Full',
    subject: 'XL Media — Payment Verified for Order {{orderNumber}}',
    body: `Dear {{customerName}},

Thank you! We have verified your payment for order {{orderNumber}}.

Total Verified Paid: {{amountPaid}}
Remaining Balance: {{balanceRemaining}}

We are preparing your order for handover and will notify you once dispatched or ready for pickup.

Warm regards,
XL Media`,
    whatsappBody: `Hi {{customerName}}, thank you! Your payment for XL Media order {{orderNumber}} is verified. Total paid: {{amountPaid}} | Balance: {{balanceRemaining}}.`,
  },
  {
    id: 'order_dispatched',
    name: 'Order Dispatched',
    triggerStatus: 'Dispatched',
    subject: 'XL Media — Order {{orderNumber}} Has Been Dispatched',
    body: `Dear {{customerName}},

Your XL Media order {{orderNumber}} is on its way to you!

Tracking / Handover Note: {{publicNote}}

Please ensure someone is available to receive the parcel at your chosen delivery address.

Warm regards,
XL Media`,
    whatsappBody: `Hi {{customerName}}, your XL Media order {{orderNumber}} has been dispatched! Note: {{publicNote}}`,
  },
  {
    id: 'order_completed',
    name: 'Order Completed',
    triggerStatus: 'Completed',
    subject: 'XL Media — Thank You for Your Order ({{orderNumber}})',
    body: `Dear {{customerName}},

Your order {{orderNumber}} is now marked as completed. Thank you for supporting XL Media — we hope your pieces bring lasting joy.

If anything requires attention, simply reply to this message referencing {{orderNumber}}.

Warm regards,
XL Media`,
    whatsappBody: `Hi {{customerName}}, thank you for choosing XL Media! Order {{orderNumber}} is complete. Let us know if we can help with anything else.`,
  },
  {
    id: 'cancellation_refund',
    name: 'Cancellation & Refund Update',
    triggerStatus: 'Refund Pending',
    subject: 'XL Media — Cancellation / Refund Update for Order {{orderNumber}}',
    body: `Dear {{customerName}},

This message confirms an update regarding your XL Media order {{orderNumber}}.

Current Status: {{status}}
Refund Note: {{publicNote}}

If a refund applies, it will be processed via EFT to your nominated South African bank account once details are confirmed.

Warm regards,
XL Media`,
    whatsappBody: `Hi {{customerName}}, update on XL Media order {{orderNumber}}: status is now {{status}}. {{publicNote}}`,
  },
];
