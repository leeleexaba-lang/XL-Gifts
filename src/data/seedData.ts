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
  legalDisclosure:
    'XL Media currently operates as a trading name of an unincorporated sole proprietorship based in Gauteng, South Africa. Update this disclosure inside Admin → Settings if and when formal CIPC registration is completed.',
  registrationNumber: 'Not applicable — Sole Proprietorship (Update in Admin if registered)',
  deliveryPolicySummary:
    'Courier delivery across Johannesburg, Sandton, and Greater Gauteng. National South African delivery options available by arrangement.',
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
    subtitle: 'General ordering, deposit, and sole-proprietor trading disclosures.',
    lastReviewed: 'Update before launch',
    content: `1. Trading Identity
This online store trades under the brand name XL Media. At launch, XL Media operates as an unincorporated sole proprietorship based in Gauteng, South Africa (not a CIPC-registered company). The legal seller's full name and contact details are maintained in the Contact Information page and configurable via Admin → Settings.

2. Ordering & Acceptance
Placing an order through this website submits an order request with a unique reference (e.g. XL-000001). An order is only accepted and placed into production or supplier procurement once the required EFT deposit has reflected in our nominated bank account and been manually verified by the store administrator.

3. Pricing & Currency
All prices are displayed in South African Rand (ZAR). Unless explicitly configured otherwise in store settings, XL Media is not registered for VAT and no VAT is charged on invoices.

4. EFT Deposits & Final Balances
Made-to-order and personalised pre-order items require a deposit (default 50%) before production begins. Uploading a proof of payment notifies us to inspect the bank account, but does not constitute proof that funds have cleared. Remaining balances become payable once items are ready for collection or dispatch.

5. Lead Times
Estimated production and delivery timeframes are published on each product page as good-faith guidance. Because personalised goods and imported/sourced blanks can experience supplier or courier delays, customers should allow reasonable buffer time before milestone event dates.

6. Governing Law
These terms are governed by the laws of the Republic of South Africa, including the Electronic Communications and Transactions Act (ECTA) and the Consumer Protection Act (CPA) where applicable. Please have a qualified South African legal practitioner review these terms prior to full commercial launch.`,
  },
  {
    id: 'privacy',
    title: 'Privacy Policy',
    subtitle: 'How XL Media collects, uses, and protects your order information.',
    lastReviewed: 'Update before launch',
    content: `1. Data Minimisation
XL Media collects only the personal information strictly necessary to process, personalise, verify EFT payments for, and deliver your order: your full name, email address, mobile phone number, delivery address (when delivery is selected), and the personalisation text you provide.

2. No Payment Card Storage
During our EFT payment phase, we do not collect or store credit or debit card numbers on this website. Proof-of-payment documents uploaded voluntarily are stored securely and accessed only by the store administrator for payment reconciliation.

3. Purpose of Use
Your details are used strictly to:
- Generate your order confirmation and unique payment reference;
- Communicate production, balance, and delivery updates;
- Arrange courier delivery or scheduled collection;
- Comply with accounting and record-keeping obligations.

4. Sharing with Third Parties
We never sell or rent your personal information. Delivery details are shared solely with the courier partner fulfilling your parcel where required.

5. Retention & Deletion
Order records are retained for accounting and customer-service continuity. You may request access to, correction of, or deletion of your personal details where not legally required to be retained by contacting the store administrator.`,
  },
  {
    id: 'popia',
    title: 'POPIA Information Notice',
    subtitle: 'Protection of Personal Information Act (Act 4 of 2013) compliance notice.',
    lastReviewed: 'Update before launch',
    content: `1. Responsible Party
XL Media (Sole Proprietorship — proprietor legal name configured in Store Settings) acts as the Responsible Party under the Protection of Personal Information Act, 2013 (POPIA).

2. Lawful Basis for Processing
Personal information is processed only with your consent and as necessary to conclude and perform the purchase contract you initiate at checkout (Section 11(1)(a)–(b) of POPIA).

3. Security Safeguards
We apply technical and organisational measures to protect customer information against unauthorised access, including:
- Restricting full customer order records exclusively to authenticated store administrators;
- Non-enumerable order tracking lookups requiring both your order number and matching email address or private tracking code;
- Masking contact details on tracking views;
- Never exposing banking credentials or secret API keys in client-side code.

4. Your Rights Under POPIA
You have the right to request confirmation of what personal information we hold about you, request correction or deletion of inaccurate data, withdraw consent for newsletter communications at any time, and lodge a complaint with the Information Regulator (South Africa) if you believe your data has been mishandled.`,
  },
  {
    id: 'delivery',
    title: 'Delivery & Collection Policy',
    subtitle: 'Johannesburg, Sandton, Greater Gauteng delivery and collection arrangements.',
    lastReviewed: 'Update before launch',
    content: `1. Initial Service Area
XL Media currently focuses on Johannesburg, Sandton, and Greater Gauteng, South Africa, with broader national courier delivery available by arrangement.

2. Delivery Charges
Standard courier fees and free-delivery thresholds are calculated transparently at checkout before you submit your order. Current figures are maintained by the store administrator in Store Settings.

3. Scheduled Collection
Where enabled by the administrator, customers may choose local collection at checkout at no courier charge. Collection addresses and appointment slots are confirmed once your order is complete and the remaining balance has been verified.

4. Dispatch Requirements
Orders with an outstanding balance are dispatched only after the final EFT payment has cleared and been verified by the administrator. Please ensure someone is available at the delivery address during business hours and provide clear gate or estate access instructions at checkout.`,
  },
  {
    id: 'returns',
    title: 'Returns & Refunds Policy',
    subtitle: 'Clear rules for standard purchases versus personalised made-to-order items.',
    lastReviewed: 'Update before launch',
    content: `1. Personalised & Made-to-Order Items
In line with Section 16 and Section 20 of the South African Consumer Protection Act (CPA) regarding special-order goods made to a consumer's specifications, personalised items embroidered or customised with names, initials, dates, or messages cannot be returned or exchanged for change of mind once production has begun.

2. Defective or Incorrect Items
If an item arrives damaged, defective, or embroidered differently from the approved order details you submitted, please notify us within 7 days of receipt with photographs. We will repair, replace, or refund the affected item at no cost to you.

3. Standard (Non-Personalised) Items
Unpersonalised everyday items in unused, unwashed, original packaging may be requested for return within 7 days of delivery. Return courier costs for change-of-mind returns are for the customer's account.

4. Cancellations & Refunds
Orders cancelled before supplier procurement or embroidery begins may be refunded (less any verified transaction costs where applicable). Approved refunds are processed via EFT to the customer's nominated bank account and tracked transparently inside the order audit log.`,
  },
  {
    id: 'personalised-conditions',
    title: 'Personalised Order Conditions',
    subtitle: 'Important guidelines for embroidery spelling, thread tones, and deposit terms.',
    lastReviewed: 'Update before launch',
    content: `1. Spelling & Capitalisation Accuracy
Personalisation text is produced exactly as submitted on your order confirmation. Please double-check spelling, capitalisation, punctuation, and dates carefully before completing checkout.

2. Digital Previews vs Stitched Finish
On-screen monogram previews illustrate layout and proportion. Slight variations in thread sheen, cotton weave texture, and screen colour calibration are a natural characteristic of embroidered textiles.

3. Changes After Checkout
Need to adjust a spelling detail? Contact us immediately quoting your XL-XXXXXX order number. Changes can only be accommodated before your order moves into Supplier Processing or Embroidery.

4. Deposit Commitment
A deposit (default 50%) funds blank procurement and custom personalisation. Deposits are verified manually against our bank statement before your production lead time begins.`,
  },
  {
    id: 'contact',
    title: 'Contact & Seller Information',
    subtitle: 'Direct support, corporate enquiries, and legal trading disclosures.',
    lastReviewed: 'Update before launch',
    content: `Trading Identity: XL Media
Legal Structure: Sole Proprietorship (Unincorporated — update in Admin → Settings when registered)
Operating Region: Johannesburg, Sandton & Greater Gauteng, South Africa

Use the live contact details displayed below this policy (automatically synchronised from Store Settings). For order updates, please include your unique order reference (e.g. XL-000001) so we can assist you promptly.

For bulk corporate, wedding party, or hospitality enquiries (10+ units), please request a tailored quotation directly from the Corporate & Custom Orders department.`,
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
