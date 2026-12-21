import { parseFillUpSheet, parseMasterAuditCsv } from '../utils/csv';

// Exact master CSV provided by the organizer (Siglakas 2027)
export const MASTER_AUDIT_CSV_RAW = `Legend: Highlighted Row = Synced from Fill-Up Sheet (Highlighted Jersey # = Captain Underlined #)  |  Faculty = Collar Jersey w/ Zipper  |  Pricing: ₱380/Jersey + ₱70 One-Time Siglakas Fee,,,,,100,"₱38,000.00","₱4,830.00","₱42,830.00","₱34,055.00",20.5% PAID,"₱8,775.00","CASH = ₱8,775.00",BANK = ₱0.00,
#,Category / Sport,Full Name,Jersey #,Order Details (Type & Size),Qty,Jersey Cost (₱),Siglakas Fee (₱),Total Due (₱),Balance (₱),Payment Status,Amount Paid (₱),Date Paid,TRANSFERRED?,Payment Mode / Notes
1,Volleyball - Women,"RODA, JUZZYNE",4,Black Main (XS) + White Main (XS),2,₱760.00,₱70.00,₱830.00,₱830.00,Unpaid,₱0.00,,,
2,Volleyball - Women,"GOTO, NAOMI YUKI",1,Black Main (S) + White Main (S),2,₱760.00,₱70.00,₱830.00,₱830.00,Unpaid,₱0.00,,,
3,Volleyball - Women,"BONGALON, CARRIE FAYE",6,Black Main (XS) + White Main (XS),2,₱760.00,₱70.00,₱830.00,₱830.00,Unpaid,₱0.00,,,
4,Volleyball - Women,"MANALO, SHARYLE",9,Black Main (S) + White Main (S),2,₱760.00,₱70.00,₱830.00,₱830.00,Unpaid,₱0.00,,,
5,Volleyball - Women,"LUCENA, EMILY LLOYD",29,Black Main (XS) + White Main (XS),2,₱760.00,₱70.00,₱830.00,₱580.00,Partial,₱250.00,12/21 CASH,,
6,Volleyball - Women,"ROMARAOG, Cristel",10,Black Main (XS) + White Main (XS),2,₱760.00,₱70.00,₱830.00,₱830.00,Unpaid,₱0.00,,,
7,Volleyball - Women,"BITANGCOR, AUBREY jEAN",17,Black Main (XS) + White Main (XS),2,₱760.00,₱70.00,₱830.00,₱380.00,Partial,₱450.00,12/17 CASH,CASHOUT,
8,Volleyball - Women,"BURGUITE, LYN",-,Pending Size / Number,0,₱0.00,₱0.00,₱0.00,₱0.00,Pending Size,₱0.00,,,No jersey # and size yet
9,Volleyball - Women,"ELNAR, AIZLE",18,Black Main (SMALL) + White Main (SMALL),2,₱760.00,₱70.00,₱830.00,₱605.00,Partial,₱225.00,12/19 CASH,CASHOUT,
10,Volleyball - Men,"MARGACINIO, Marvhon",10,Black Main (Medium) + White Main (Medium),2,₱760.00,₱70.00,₱830.00,₱830.00,Unpaid,₱0.00,,,
11,Volleyball - Men,"DELA TORRE, Ianlee",1,Black Main (XS) + White Main (XS),2,₱760.00,₱70.00,₱830.00,₱830.00,Unpaid,₱0.00,,,
12,Volleyball - Men,"MARQUITA, Raymond",2,Black Main (LARGE) + White Main (LARGE),2,₱760.00,₱70.00,₱830.00,-₱20.00,Paid,₱850.00,12/18 CASH,,
13,Volleyball - Men,"MARTINEZ, Sean",4,White Main (small),1,₱380.00,₱70.00,₱450.00,₱0.00,Paid,₱450.00,12/18 CASH,,
14,Volleyball - Men,"DOMINGUEZ, Robert",5,Black Main (Large) + White Main (LARGE),2,₱760.00,₱70.00,₱830.00,₱0.00,Paid,₱830.00,12/18 CASH,,
15,Volleyball - Men,"TAJANLANGIT, Nash",6,Black Main (large) + White Main (large),2,₱760.00,₱70.00,₱830.00,₱830.00,Unpaid,₱0.00,,,
16,Volleyball - Men,"DELMO, Seth",7,Black Main (XL) + White Main (XL),2,₱760.00,₱70.00,₱830.00,₱430.00,Partial,₱400.00,12/21 CASH,,
17,Volleyball - Men,"NASAYAO, Von Zedrick",14,Black Main (Medium) + White Main (Medium),2,₱760.00,₱70.00,₱830.00,₱830.00,Unpaid,₱0.00,,,
18,Volleyball - Men,"BERDIDA, Van",17,Black Main (Medium) + White Main (Medium),2,₱760.00,₱70.00,₱830.00,₱830.00,Unpaid,₱0.00,,,
19,Volleyball - Men,"ARANAS, Eljhin",23,Black Main (Medium) + White Main (Small),2,₱760.00,₱70.00,₱830.00,₱830.00,Unpaid,₱0.00,,,
20,Volleyball - Men,"DANIEL, Lei Kyro",24,Black Main (XL) + White Main (XL),2,₱760.00,₱70.00,₱830.00,₱0.00,Paid,₱830.00,12/21 CASH,,
21,Volleyball - Men,"REYES, Chris Aidan",29,Black Main (3XL) + White Main (3XL),2,₱760.00,₱70.00,₱830.00,₱830.00,Unpaid,₱0.00,,,
22,Volleyball - Men,"ABAD, Mico",30,Black Main (LARGE) + White Main (LARGE),2,₱760.00,₱70.00,₱830.00,₱830.00,Unpaid,₱0.00,,,
23,Volleyball - Men,"ABANTE, Samuel",67,Black Main (LARGE) + White Main (LARGE),2,₱760.00,₱70.00,₱830.00,₱830.00,Unpaid,₱0.00,,,
24,Volleyball - Men,"TABELISMA, Kyle",15,Black Main (SMALL) + White Main (SMALL),2,₱760.00,₱70.00,₱830.00,₱530.00,Partial,₱300.00,12/18 CASH,,
25,Volleyball - Men,"DELMO, Saimon",11,Black Main (3XL) + White Main (3XL),2,₱760.00,₱70.00,₱830.00,₱730.00,Partial,₱100.00,12/18 CASH,,
26,Volleyball - Men,"OLAMIT, Rodmar",25,Black Main (medium),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
27,Volleyball - Men,"ALVIAR, Nicus",22,Black Main (medium),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
28,Basketball - Men,"ARROGANCIA, Ashley",30,Black Sando (Large),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,FULLY PAID (per master sheet)
29,Basketball - Men,"AGUILLON, Ryan",2,Black Sando (Medium),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
30,Basketball - Men,"ARCETA, Rhylee",14,Black Sando (Medium),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
31,Basketball - Men,"SABADO, Alexie",9,Black Sando (Large),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
32,Basketball - Men,"DIME, Lucky",16,Black Sando (Medium),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
33,Basketball - Men,"BASQUINAS, Justine",28,Black Sando (Medium),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
34,Basketball - Men,"OMBIANG, James",7,Black Sando (Medium),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
35,Basketball - Men,"AMPONIN, johngabriel",4,Black Sando (Medium),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
36,Basketball - Men,"RAMOS, Alexander",22,Black Sando (Medium),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
37,Basketball - Men,"TAGALOGUIN, giangabriel",15,Black Sando (large),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
38,Basketball - Men,GARCIA,13,Pending Size / Number,0,₱0.00,₱0.00,₱0.00,₱0.00,Pending Size,₱0.00,,,No jersey # and size yet
39,Basketball - Men,PARUNGAO,25,Pending Size / Number,0,₱0.00,₱0.00,₱0.00,₱0.00,Pending Size,₱0.00,,,No jersey # and size yet
40,Basketball - Men,ACUPIDO,21,Pending Size / Number,0,₱0.00,₱0.00,₱0.00,₱0.00,Pending Size,₱0.00,,,No jersey # and size yet
41,Basketball - Men,CABALUNA,1,Pending Size / Number,0,₱0.00,₱0.00,₱0.00,₱0.00,Pending Size,₱0.00,,,No jersey # and size yet
42,Basketball - Men,FERNANDEZ,0,Pending Size / Number,0,₱0.00,₱0.00,₱0.00,₱0.00,Pending Size,₱0.00,,,No jersey # and size yet
43,Table Tennis - Men,"Calapiz, John Clyde",24,Black Main (large),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
44,Table Tennis - Women,"QUINDIPAN, Sophia Elaine",04,Black Main (SMALL),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
45,Badminton - Men,"Zamora, Jorenz",28,Black Main (LARGE),1,₱380.00,₱70.00,₱450.00,₱0.00,Paid,₱450.00,12/14 CASH,,FULLY PAID
46,Badminton - Men,"Bayogbog, Matt",28,Black Main (XL),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
47,Badminton - Men,"Estoesta, Jerum",11,Black Main (medium),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
48,Badminton - Men,"RODRIGUEZ, Russel",11,Black Main (LARGE),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
49,Badminton - Women,"AÑONUEVO, zyrone jhille",23,Black Main (Large),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
50,Badminton - Women,"ENABE, diane nicole",17,Black Main (xs),1,₱380.00,₱70.00,₱450.00,₱250.00,Partial,₱200.00,12/17 CASH,,
51,Badminton - Women,"CASLIB, Princess",16,Black Main (Medium),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
52,Chess - Men,"MAESHIMA, JHED",10,Black Main (XL),1,₱380.00,₱70.00,₱450.00,₱0.00,Paid,₱450.00,12/17 CASH,,
53,Chess - Men,"SARE, LUIS",27,Black Main (L),1,₱380.00,₱70.00,₱450.00,₱0.00,Paid,₱450.00,12/17 CASH,CASHOUT -10,
54,Chess - Men,"ARELLANO, KIEV",14,Black Main (LARGE),1,₱380.00,₱70.00,₱450.00,₱225.00,Partial,₱225.00,12/17 CASH,,
55,Chess - Men,"CRUZ, NATHAN",02,Black Main (LARGE),1,₱380.00,₱70.00,₱450.00,₱225.00,Partial,₱225.00,12/17 CASH,,
56,Chess - Men,"JALE, JAZDY",18,Black Main (LARGE),1,₱380.00,₱70.00,₱450.00,₱225.00,Partial,₱225.00,12/17 CASH,,
57,Chess - Women,"villaverde, clarivette",20,Black Main (small),1,₱380.00,₱70.00,₱450.00,₱225.00,Partial,₱225.00,12/17 CASH,,
58,Chess - Women,"BAUTISTA, MAXINE",4,Black Main (xs),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,
59,Chess - Women,"arios, QUEEN",20,Black Main (xs),1,₱380.00,₱70.00,₱450.00,₱0.00,Paid,₱450.00,12/17 CASH,,
60,Chess - Women,"igros, hanna",13,Black Main (large),1,₱380.00,₱70.00,₱450.00,₱225.00,Partial,₱225.00,12/17 CASH,,
61,Magpapasabay / Others,"MARGACINIO, Marvhon",10,Black Sando (SMALL),1,₱380.00,₱0.00,₱380.00,₱380.00,Unpaid,₱0.00,,,VBALL - PASABAY | ₱70 fee on main player row | kapatid ni marvhon
62,Magpapasabay / Others,"BURCA, Yesha",06,Black Main (SMALL),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,non- player
63,Magpapasabay / Others,"LUNA, Kier",17,Black Main (3XL),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,non- player
64,Magpapasabay / Others,"SABORDO, kate",24,White Libero (small),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,FACULTY | COLLAR JERSEY W/ ZIPPER | IT - PASABAY (200 PAID)
65,Magpapasabay / Others,"ARANAS, ELJHIN",15,Black Sando (SMALL),1,₱380.00,₱0.00,₱380.00,₱380.00,Unpaid,₱0.00,,,VBALL - PASABAY | ₱70 fee on main player row | Naomi - friend pinasabay
66,Magpapasabay / Others,"arios, queen",04,White Libero (xs),1,₱380.00,₱0.00,₱380.00,₱380.00,Unpaid,₱0.00,,,chess player | ₱70 fee on main player row | THM -PASABAY
67,Magpapasabay / Others,"anonuevo, zyrone",23,White Libero (large),1,₱380.00,₱0.00,₱380.00,₱380.00,Unpaid,₱0.00,,,badminton
68,Magpapasabay / Others,"ruffy, zyrone",23,Black Main (medium),1,₱380.00,₱0.00,₱380.00,₱380.00,Unpaid,₱0.00,,,kay zyrone 2jersey papagawa
69,Magpapasabay / Others,"URBANO, Jhon Ashly",18,Black Sando (SMALL),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,"magkasama to, order ni Jhon"
70,Magpapasabay / Others,"TUAZON, Eljhun",35,Black Main (MEDIUM),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,"magkasama to, order ni Jhon"
71,Magpapasabay / Others,PALLEN,16,White Libero (XS),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,kasama ni pads
72,Magpapasabay / Others,"MARGACINIO, Francis",17,White Libero (XL),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,kapatid ni marvhon
73,Magpapasabay / Others,"BEJAR, Sir Adam",8,Black Main (Medium) + White Libero (Medium),2,₱760.00,₱70.00,₱830.00,₱830.00,Unpaid,₱0.00,,,FACULTY | COLLAR JERSEY W/ ZIPPER
74,Magpapasabay / Others,"FERNANDEZ, Sir Jerald",1,Black Sando (Medium),1,₱380.00,₱70.00,₱450.00,₱200.00,Partial,₱250.00,12/21 CASH,CASHOUT,Sando
75,Magpapasabay / Others,"CELESTINO, Archie",1,Black Main (Medium),1,₱380.00,₱70.00,₱450.00,₱250.00,Partial,₱200.00,12/14 CASH,,IT - PASABAY (200 PAID)
76,Magpapasabay / Others,CADIZ,9,Black Main (XL),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,Naomi - friend pinasabay
77,Magpapasabay / Others,"TEORICA, Ius",07,Black Sando (MEDIUM),1,₱380.00,₱70.00,₱450.00,₱200.00,Partial,₱250.00,12/16 CASH,CASHOUT,THM -PASABAY
78,Magpapasabay / Others,"CASLIB, Princess",16,White Libero (SMALL),1,₱380.00,₱0.00,₱380.00,₱380.00,Unpaid,₱0.00,,,BADMINTON - PASABAY | ₱70 fee on main player row
79,Magpapasabay / Others,"SOFIA, Pia Casio",17,Black Main (Medium),1,₱380.00,₱70.00,₱450.00,₱200.00,Partial,₱250.00,12/18 CASH,CASHOUT,CPE- OLD VBALL PLAYER
80,Magpapasabay / Others,"MARTINEZ, Sean",4,Black Sando (SMALL),1,₱380.00,₱0.00,₱380.00,₱365.00,Partial,₱15.00,12/18 CASH,,VBALL - PASABAY | ₱70 fee on main player row
81,Magpapasabay / Others,"MAGALONA, Rey John",05,Black Main (MEDIUM),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,2nd year BMMA
82,Magpapasabay / Others,"CABRIOLE, Filby",27,Black Main (LARGE),1,₱380.00,₱70.00,₱450.00,₱450.00,Unpaid,₱0.00,,,Coach BADMINTon`;

// Exact Fill-Up Form GSheet sample provided by the organizer
export const FILL_UP_SHEET_RAW = `BDVT MENS,,,,,,
SEQ,SURNAME,FIRST NAME,NO#,"BLACK (MAIN SHIRT)
SIZE","WHITE (MAIN SHIRT)
SIZE",NOTE
ex.,REYES,JOHN,1,SMALL,-,-
,,,,,,
,,,,,,
1,RODA,JUZZYNE ,4,XS,XS,
2,GOTO,NAOMI YUKI,1,S,S,
3,BONGALON,CARRIE FAYE,6,XS,XS,
4,MANALO,SHARYLE,9,S,S,
5,LUCENA,EMILY LLOYD,29,XS,XS,
6,ROMARAOG,Cristel,10,XS,XS,
7,BITANGCOR,AUBREY jEAN,17,XS,XS,
8,BURGUITE,LYN,,,,
9,ELNAR,AIZLE,18,SMALL,SMALL,`;

export const getSeedOrders = (ownerId = 'local') =>
  parseMasterAuditCsv(MASTER_AUDIT_CSV_RAW, ownerId);

export const INITIAL_FILL_UP_ROWS = parseFillUpSheet(FILL_UP_SHEET_RAW);
