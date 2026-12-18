import type { Editorial } from '../types/manga.ts';

export type CatalogCategory =
  | 'Shōnen'
  | 'Deportes'
  | 'Comedia Romántica'
  | 'Seinen'
  | 'Shōjo'
  | 'Acción / Fantasía';

export interface CatalogMangaItem {
  id: number;
  title: string;
  creator: string;
  category: CatalogCategory;
  editorial: Editorial;
  totalVolumes: number;
  status: 'En emisión' | 'En publicación' | 'Finalizado' | 'En pausa';
  salesBadge: string;
  googleBooksQuery: string;
  buyUrl: string;
}

export interface CatalogSeriesPack {
  editionName: string;
  format: string;
  searchQuery: string;
  editorial: Editorial;
  pages: number;
}

export const MANGA_CATALOG: CatalogMangaItem[] = [
	{
		id: 1,
		title: "One Piece",
		creator: "Eiichirō Oda",
		category: "Shōnen",
		editorial: "Planeta",
		totalVolumes: 111,
		status: "En publicación",
		salesBadge: "+600M copias vendidas",
		googleBooksQuery: "One Piece Vol. 1 Eiichiro Oda manga",
		buyUrl: "https://www.amazon.com/s?k=One+Piece+Vol+1+Manga"
	},
	{
		id: 2,
		title: "Jujutsu Kaisen",
		creator: "Gege Akutami",
		category: "Shōnen",
		editorial: "Norma",
		totalVolumes: 30,
		status: "Finalizado",
		salesBadge: "+150M copias vendidas",
		googleBooksQuery: "Jujutsu Kaisen Vol. 1 Gege Akutami manga",
		buyUrl: "https://www.amazon.com/s?k=Jujutsu+Kaisen+Vol+1+Manga"
	},
	{
		id: 3,
		title: "Kimetsu no Yaiba (Demon Slayer)",
		creator: "Koyoharu Gotouge",
		category: "Shōnen",
		editorial: "Norma",
		totalVolumes: 23,
		status: "Finalizado",
		salesBadge: "+220M copias vendidas",
		googleBooksQuery: "Demon Slayer Kimetsu no Yaiba Vol. 1 Koyoharu Gotouge manga",
		buyUrl: "https://www.amazon.com/s?k=Demon+Slayer+Kimetsu+no+Yaiba+Vol+1+Manga"
	},
	{
		id: 4,
		title: "My Hero Academia",
		creator: "Kōhei Horikoshi",
		category: "Shōnen",
		editorial: "Planeta",
		totalVolumes: 42,
		status: "Finalizado",
		salesBadge: "+100M copias vendidas",
		googleBooksQuery: "My Hero Academia Vol. 1 Kohei Horikoshi manga",
		buyUrl: "https://www.amazon.com/s?k=My+Hero+Academia+Vol+1+Manga"
	},
	{
		id: 5,
		title: "Tokyo Revengers",
		creator: "Ken Wakui",
		category: "Shōnen",
		editorial: "Norma",
		totalVolumes: 31,
		status: "Finalizado",
		salesBadge: "+80M copias vendidas",
		googleBooksQuery: "Tokyo Revengers Vol. 1 Ken Wakui manga",
		buyUrl: "https://www.amazon.com/s?k=Tokyo+Revengers+Vol+1+Manga"
	},
	{
		id: 6,
		title: "Chainsaw Man",
		creator: "Tatsuki Fujimoto",
		category: "Shōnen",
		editorial: "Norma",
		totalVolumes: 20,
		status: "En publicación",
		salesBadge: "Top ventas Oricon",
		googleBooksQuery: "Chainsaw Man Vol. 1 Tatsuki Fujimoto manga",
		buyUrl: "https://www.amazon.com/s?k=Chainsaw+Man+Vol+1+Manga"
	},
	{
		id: 7,
		title: "Dandadan",
		creator: "Yukinobu Tatsu",
		category: "Shōnen",
		editorial: "Norma",
		totalVolumes: 19,
		status: "En publicación",
		salesBadge: "Top 3 anual Japón",
		googleBooksQuery: "Dandadan Vol. 1 Yukinobu Tatsu manga",
		buyUrl: "https://www.amazon.com/s?k=Dandadan+Vol+1+Manga"
	},
	{
		id: 8,
		title: "Spy × Family",
		creator: "Tatsuya Endo",
		category: "Shōnen",
		editorial: "Ivrea",
		totalVolumes: 15,
		status: "En publicación",
		salesBadge: "+35M copias vendidas",
		googleBooksQuery: "Spy x Family Vol. 1 Tatsuya Endo manga",
		buyUrl: "https://www.amazon.com/s?k=Spy+x+Family+Vol+1+Manga"
	},
	{
		id: 9,
		title: "Frieren: Beyond Journey's End",
		creator: "Kanehito Yamada, Tsukasa Abe",
		category: "Shōnen",
		editorial: "Norma",
		totalVolumes: 14,
		status: "En publicación",
		salesBadge: "Top 6 anual Japón",
		googleBooksQuery: "Frieren Beyond Journey's End Vol. 1 Kanehito Yamada manga",
		buyUrl: "https://www.amazon.com/s?k=Frieren+Beyond+Journeys+End+Vol+1+Manga"
	},
	{
		id: 10,
		title: "Sakamoto Days",
		creator: "Yuto Suzuki",
		category: "Shōnen",
		editorial: "Ivrea",
		totalVolumes: 21,
		status: "En publicación",
		salesBadge: "Top 10 anual Oricon",
		googleBooksQuery: "Sakamoto Days Vol. 1 Yuto Suzuki manga",
		buyUrl: "https://www.amazon.com/s?k=Sakamoto+Days+Vol+1+Manga"
	},
	{
		id: 11,
		title: "Attack on Titan (Shingeki no Kyojin)",
		creator: "Hajime Isayama",
		category: "Shōnen",
		editorial: "Norma",
		totalVolumes: 34,
		status: "Finalizado",
		salesBadge: "+140M copias vendidas",
		googleBooksQuery: "Attack on Titan Vol. 1 Hajime Isayama manga",
		buyUrl: "https://www.amazon.com/s?k=Attack+on+Titan+Vol+1+Manga"
	},
	{
		id: 12,
		title: "Hunter × Hunter",
		creator: "Yoshihiro Togashi",
		category: "Shōnen",
		editorial: "Panini",
		totalVolumes: 38,
		status: "En publicación",
		salesBadge: "+100M copias vendidas",
		googleBooksQuery: "Hunter x Hunter Vol. 1 Yoshihiro Togashi manga",
		buyUrl: "https://www.amazon.com/s?k=Hunter+x+Hunter+Vol+1+Manga"
	},
	{
		id: 13,
		title: "Kaiju No. 8",
		creator: "Naoya Matsumoto",
		category: "Shōnen",
		editorial: "Planeta",
		totalVolumes: 15,
		status: "En publicación",
		salesBadge: "Superventas Jump+",
		googleBooksQuery: "Kaiju No. 8 Vol. 1 Naoya Matsumoto manga",
		buyUrl: "https://www.amazon.com/s?k=Kaiju+No+8+Vol+1+Manga"
	},
	{
		id: 14,
		title: "Black Clover",
		creator: "Yūki Tabata",
		category: "Shōnen",
		editorial: "Norma",
		totalVolumes: 36,
		status: "En publicación",
		salesBadge: "Superventas Shōnen Jump",
		googleBooksQuery: "Black Clover Vol. 1 Yuki Tabata manga",
		buyUrl: "https://www.amazon.com/s?k=Black+Clover+Vol+1+Manga"
	},
	{
		id: 15,
		title: "Bleach",
		creator: "Tite Kubo",
		category: "Shōnen",
		editorial: "Panini",
		totalVolumes: 74,
		status: "Finalizado",
		salesBadge: "+130M copias vendidas",
		googleBooksQuery: "Bleach Vol. 1 Tite Kubo manga",
		buyUrl: "https://www.amazon.com/s?k=Bleach+Vol+1+Manga"
	},
	{
		id: 16,
		title: "Naruto",
		creator: "Masashi Kishimoto",
		category: "Shōnen",
		editorial: "Planeta",
		totalVolumes: 72,
		status: "Finalizado",
		salesBadge: "+250M copias vendidas",
		googleBooksQuery: "Naruto Vol. 1 Masashi Kishimoto manga",
		buyUrl: "https://www.amazon.com/s?k=Naruto+Vol+1+Manga"
	},
	{
		id: 17,
		title: "Dragon Ball Super",
		creator: "Akira Toriyama, Toyotarou",
		category: "Shōnen",
		editorial: "Planeta",
		totalVolumes: 24,
		status: "En publicación",
		salesBadge: "Top ventas internacional",
		googleBooksQuery: "Dragon Ball Super Vol. 1 Akira Toriyama Toyotarou manga",
		buyUrl: "https://www.amazon.com/s?k=Dragon+Ball+Super+Vol+1+Manga"
	},
	{
		id: 18,
		title: "Dr. Stone",
		creator: "Riichiro Inagaki, Boichi",
		category: "Shōnen",
		editorial: "Ivrea",
		totalVolumes: 27,
		status: "Finalizado",
		salesBadge: "Superventas Shōnen Jump",
		googleBooksQuery: "Dr. Stone Vol. 1 Riichiro Inagaki Boichi manga",
		buyUrl: "https://www.amazon.com/s?k=Dr+Stone+Vol+1+Manga"
	},
	{
		id: 19,
		title: "Kagurabachi",
		creator: "Takeru Hokazono",
		category: "Shōnen",
		editorial: "Planeta",
		totalVolumes: 7,
		status: "En publicación",
		salesBadge: "Top 20 revelación Japón",
		googleBooksQuery: "Kagurabachi Vol. 1 Takeru Hokazono manga",
		buyUrl: "https://www.amazon.com/s?k=Kagurabachi+Vol+1+Manga"
	},
	{
		id: 20,
		title: "Yomi no Tsugai",
		creator: "Hiromu Arakawa",
		category: "Shōnen",
		editorial: "Norma",
		totalVolumes: 9,
		status: "En publicación",
		salesBadge: "Top 10 anual Oricon",
		googleBooksQuery: "Daemons of the Shadow Realm Yomi no Tsugai Vol. 1 Hiromu Arakawa manga",
		buyUrl: "https://www.amazon.com/s?k=Yomi+no+Tsugai+Daemons+of+the+Shadow+Realm+Vol+1+Manga"
	},
	{
		id: 21,
		title: "Blue Lock",
		creator: "Muneyuki Kaneshiro, Yusuke Nomura (Fútbol)",
		category: "Deportes",
		editorial: "Planeta",
		totalVolumes: 33,
		status: "En publicación",
		salesBadge: "+65M copias vendidas",
		googleBooksQuery: "Blue Lock Vol. 1 Muneyuki Kaneshiro manga",
		buyUrl: "https://www.amazon.com/s?k=Blue+Lock+Vol+1+Manga"
	},
	{
		id: 22,
		title: "Haikyu!!",
		creator: "Haruichi Furudate (Voleibol)",
		category: "Deportes",
		editorial: "Planeta",
		totalVolumes: 45,
		status: "Finalizado",
		salesBadge: "+75M copias vendidas",
		googleBooksQuery: "Haikyu!! Vol. 1 Haruichi Furudate manga",
		buyUrl: "https://www.amazon.com/s?k=Haikyu+Vol+1+Manga"
	},
	{
		id: 23,
		title: "Slam Dunk",
		creator: "Takehiko Inoue (Baloncesto)",
		category: "Deportes",
		editorial: "Ivrea",
		totalVolumes: 31,
		status: "Finalizado",
		salesBadge: "+185M copias vendidas",
		googleBooksQuery: "Slam Dunk Vol. 1 Takehiko Inoue manga",
		buyUrl: "https://www.amazon.com/s?k=Slam+Dunk+Vol+1+Manga"
	},
	{
		id: 24,
		title: "Ao Ashi",
		creator: "Yūgo Kobayashi (Fútbol)",
		category: "Deportes",
		editorial: "Norma",
		totalVolumes: 39,
		status: "En publicación",
		salesBadge: "+20M copias vendidas",
		googleBooksQuery: "Aoashi Vol. 1 Yugo Kobayashi manga",
		buyUrl: "https://www.amazon.com/s?k=Ao+Ashi+Vol+1+Manga"
	},
	{
		id: 25,
		title: "Hajime no Ippo",
		creator: "George Morikawa (Boxeo)",
		category: "Deportes",
		editorial: "Planeta",
		totalVolumes: 143,
		status: "En publicación",
		salesBadge: "+100M copias vendidas",
		googleBooksQuery: "Hajime no Ippo Vol. 1 George Morikawa manga",
		buyUrl: "https://www.amazon.com/s?k=Hajime+no+Ippo+Vol+1+Manga"
	},
	{
		id: 26,
		title: "Captain Tsubasa",
		creator: "Yōichi Takahashi (Fútbol)",
		category: "Deportes",
		editorial: "Planeta",
		totalVolumes: 37,
		status: "Finalizado",
		salesBadge: "+90M copias vendidas",
		googleBooksQuery: "Captain Tsubasa Vol. 1 Yoichi Takahashi manga",
		buyUrl: "https://www.amazon.com/s?k=Captain+Tsubasa+Vol+1+Manga"
	},
	{
		id: 27,
		title: "Major / Major 2nd",
		creator: "Takuya Mitsuda (Béisbol)",
		category: "Deportes",
		editorial: "Importación",
		totalVolumes: 30,
		status: "En publicación",
		salesBadge: "+66M copias vendidas",
		googleBooksQuery: "Major 2nd Vol. 1 Takuya Mitsuda manga",
		buyUrl: "https://www.amazon.com/s?k=Major+2nd+Takuya+Mitsuda+Vol+1+Manga"
	},
	{
		id: 28,
		title: "The Prince of Tennis",
		creator: "Takeshi Konomi (Tenis)",
		category: "Deportes",
		editorial: "Importación",
		totalVolumes: 42,
		status: "Finalizado",
		salesBadge: "+60M copias vendidas",
		googleBooksQuery: "The Prince of Tennis Vol. 1 Takeshi Konomi manga",
		buyUrl: "https://www.amazon.com/s?k=The+Prince+of+Tennis+Vol+1+Manga"
	},
	{
		id: 29,
		title: "Ace of Diamond (Daiya no Ace)",
		creator: "Yuji Terajima (Béisbol)",
		category: "Deportes",
		editorial: "Importación",
		totalVolumes: 47,
		status: "Finalizado",
		salesBadge: "+40M copias vendidas",
		googleBooksQuery: "Ace of the Diamond Vol. 1 Yuji Terajima manga",
		buyUrl: "https://www.amazon.com/s?k=Ace+of+Diamond+Vol+1+Manga"
	},
	{
		id: 30,
		title: "Kuroko's Basketball",
		creator: "Tadatoshi Fujimaki (Baloncesto)",
		category: "Deportes",
		editorial: "Ivrea",
		totalVolumes: 30,
		status: "Finalizado",
		salesBadge: "+31M copias vendidas",
		googleBooksQuery: "Kuroko's Basketball Vol. 1 Tadatoshi Fujimaki manga",
		buyUrl: "https://www.amazon.com/s?k=Kurokos+Basketball+Vol+1+Manga"
	},
	{
		id: 31,
		title: "Yowamushi Pedal",
		creator: "Wataru Watanabe (Ciclismo)",
		category: "Deportes",
		editorial: "Importación",
		totalVolumes: 94,
		status: "En publicación",
		salesBadge: "+30M copias vendidas",
		googleBooksQuery: "Yowamushi Pedal Vol. 1 Wataru Watanabe manga",
		buyUrl: "https://www.amazon.com/s?k=Yowamushi+Pedal+Vol+1+Manga"
	},
	{
		id: 32,
		title: "Eyeshield 21",
		creator: "Riichiro Inagaki, Yusuke Murata (Fútbol americano)",
		category: "Deportes",
		editorial: "Planeta",
		totalVolumes: 37,
		status: "Finalizado",
		salesBadge: "+26M copias vendidas",
		googleBooksQuery: "Eyeshield 21 Vol. 1 Riichiro Inagaki Yusuke Murata manga",
		buyUrl: "https://www.amazon.com/s?k=Eyeshield+21+Vol+1+Manga"
	},
	{
		id: 33,
		title: "Ahiru no Sora",
		creator: "Takeshi Hinata (Baloncesto)",
		category: "Deportes",
		editorial: "Importación",
		totalVolumes: 51,
		status: "En publicación",
		salesBadge: "+24M copias vendidas",
		googleBooksQuery: "Ahiru no Sora Vol. 1 Takeshi Hinata manga",
		buyUrl: "https://www.amazon.com/s?k=Ahiru+no+Sora+Vol+1+Manga"
	},
	{
		id: 34,
		title: "Medalist",
		creator: "Tsurumaikada (Patinaje artístico)",
		category: "Deportes",
		editorial: "Ivrea",
		totalVolumes: 12,
		status: "En publicación",
		salesBadge: "Éxito en ventas 2025-2026",
		googleBooksQuery: "Medalist Vol. 1 Tsurumaikada manga",
		buyUrl: "https://www.amazon.com/s?k=Medalist+Vol+1+Tsurumaikada+Manga"
	},
	{
		id: 35,
		title: "Oblivion Battery (Bōkyaku Battery)",
		creator: "Eko Mikawa (Béisbol)",
		category: "Deportes",
		editorial: "Importación",
		totalVolumes: 21,
		status: "En publicación",
		salesBadge: "Top ventas deportivas",
		googleBooksQuery: "Oblivion Battery Bokyaku Battery Vol. 1 Eko Mikawa manga",
		buyUrl: "https://www.amazon.com/s?k=Oblivion+Battery+Bokyaku+Battery+Vol+1+Manga"
	},
	{
		id: 36,
		title: "Blue Box (Ao no Hako)",
		creator: "Kōji Miura",
		category: "Comedia Romántica",
		editorial: "Planeta",
		totalVolumes: 19,
		status: "En publicación",
		salesBadge: "+8M copias vendidas",
		googleBooksQuery: "Blue Box Vol. 1 Kouji Miura manga",
		buyUrl: "https://www.amazon.com/s?k=Blue+Box+Vol+1+Manga"
	},
	{
		id: 37,
		title: "The Fragrant Flower Blooms with Dignity",
		creator: "Saka Mikami",
		category: "Comedia Romántica",
		editorial: "Milky Way",
		totalVolumes: 16,
		status: "En publicación",
		salesBadge: "Top 10 anual Oricon",
		googleBooksQuery: "The Fragrant Flower Blooms with Dignity Vol. 1 Saka Mikami manga",
		buyUrl: "https://www.amazon.com/s?k=The+Fragrant+Flower+Blooms+with+Dignity+Vol+1+Manga"
	},
	{
		id: 38,
		title: "Kaguya-sama: Love Is War",
		creator: "Aka Akasaka",
		category: "Comedia Romántica",
		editorial: "Ivrea",
		totalVolumes: 28,
		status: "Finalizado",
		salesBadge: "+22M copias vendidas",
		googleBooksQuery: "Kaguya-sama Love Is War Vol. 1 Aka Akasaka manga",
		buyUrl: "https://www.amazon.com/s?k=Kaguya-sama+Love+Is+War+Vol+1+Manga"
	},
	{
		id: 39,
		title: "The Quintessential Quintuplets",
		creator: "Negi Haruba",
		category: "Comedia Romántica",
		editorial: "Norma",
		totalVolumes: 14,
		status: "Finalizado",
		salesBadge: "+20M copias vendidas",
		googleBooksQuery: "The Quintessential Quintuplets Vol. 1 Negi Haruba manga",
		buyUrl: "https://www.amazon.com/s?k=The+Quintessential+Quintuplets+Vol+1+Manga"
	},
	{
		id: 40,
		title: "Komi Can't Communicate",
		creator: "Tomohito Oda",
		category: "Comedia Romántica",
		editorial: "Ivrea",
		totalVolumes: 37,
		status: "Finalizado",
		salesBadge: "+15M copias vendidas",
		googleBooksQuery: "Komi Can't Communicate Vol. 1 Tomohito Oda manga",
		buyUrl: "https://www.amazon.com/s?k=Komi+Cant+Communicate+Vol+1+Manga"
	},
	{
		id: 41,
		title: "My Dress-Up Darling",
		creator: "Shinichi Fukuda",
		category: "Comedia Romántica",
		editorial: "Panini",
		totalVolumes: 15,
		status: "Finalizado",
		salesBadge: "+13M copias vendidas",
		googleBooksQuery: "My Dress-Up Darling Vol. 1 Shinichi Fukuda manga",
		buyUrl: "https://www.amazon.com/s?k=My+Dress-Up+Darling+Vol+1+Manga"
	},
	{
		id: 42,
		title: "Rent-A-Girlfriend",
		creator: "Reiji Miyajima",
		category: "Comedia Romántica",
		editorial: "Ivrea",
		totalVolumes: 40,
		status: "En publicación",
		salesBadge: "+13M copias vendidas",
		googleBooksQuery: "Rent-A-Girlfriend Vol. 1 Reiji Miyajima manga",
		buyUrl: "https://www.amazon.com/s?k=Rent-A-Girlfriend+Vol+1+Manga"
	},
	{
		id: 43,
		title: "Horimiya",
		creator: "HERO, Daisuke Hagiwara",
		category: "Comedia Romántica",
		editorial: "Norma",
		totalVolumes: 17,
		status: "Finalizado",
		salesBadge: "+10M copias vendidas",
		googleBooksQuery: "Horimiya Vol. 1 HERO Daisuke Hagiwara manga",
		buyUrl: "https://www.amazon.com/s?k=Horimiya+Vol+1+Manga"
	},
	{
		id: 44,
		title: "Wotakoi: Love Is Hard for Otaku",
		creator: "Fujita",
		category: "Comedia Romántica",
		editorial: "Panini",
		totalVolumes: 11,
		status: "Finalizado",
		salesBadge: "+12M copias vendidas",
		googleBooksQuery: "Wotakoi Love Is Hard for Otaku Vol. 1 Fujita manga",
		buyUrl: "https://www.amazon.com/s?k=Wotakoi+Love+Is+Hard+for+Otaku+Vol+1+Manga"
	},
	{
		id: 45,
		title: "Kimi ni Todoke: From Me to You",
		creator: "Karuho Shiina",
		category: "Comedia Romántica",
		editorial: "Planeta",
		totalVolumes: 30,
		status: "Finalizado",
		salesBadge: "+36M copias vendidas",
		googleBooksQuery: "Kimi ni Todoke From Me to You Vol. 1 Karuho Shiina manga",
		buyUrl: "https://www.amazon.com/s?k=Kimi+ni+Todoke+Vol+1+Manga"
	},
	{
		id: 46,
		title: "The Dangers in My Heart",
		creator: "Norio Sakurai",
		category: "Comedia Romántica",
		editorial: "Ivrea",
		totalVolumes: 12,
		status: "En publicación",
		salesBadge: "+5M copias vendidas",
		googleBooksQuery: "The Dangers in My Heart Vol. 1 Norio Sakurai manga",
		buyUrl: "https://www.amazon.com/s?k=The+Dangers+in+My+Heart+Vol+1+Manga"
	},
	{
		id: 47,
		title: "Don't Toy with Me, Miss Nagatoro",
		creator: "Nanashi",
		category: "Comedia Romántica",
		editorial: "Ivrea",
		totalVolumes: 20,
		status: "Finalizado",
		salesBadge: "+5M copias vendidas",
		googleBooksQuery: "Don't Toy With Me Miss Nagatoro Vol. 1 Nanashi manga",
		buyUrl: "https://www.amazon.com/s?k=Dont+Toy+with+Me+Miss+Nagatoro+Vol+1+Manga"
	},
	{
		id: 48,
		title: "Teasing Master Takagi-san",
		creator: "Sōichirō Yamamoto",
		category: "Comedia Romántica",
		editorial: "Ivrea",
		totalVolumes: 20,
		status: "Finalizado",
		salesBadge: "+12M copias vendidas",
		googleBooksQuery: "Teasing Master Takagi-san Vol. 1 Soichiro Yamamoto manga",
		buyUrl: "https://www.amazon.com/s?k=Teasing+Master+Takagi-san+Vol+1+Manga"
	},
	{
		id: 49,
		title: "My Love Story with Yamada-kun at Lv999",
		creator: "Mashiro",
		category: "Comedia Romántica",
		editorial: "Distrito Manga",
		totalVolumes: 10,
		status: "En publicación",
		salesBadge: "+5M copias vendidas",
		googleBooksQuery: "My Love Story with Yamada-kun at Lv999 Vol. 1 Mashiro manga",
		buyUrl: "https://www.amazon.com/s?k=My+Love+Story+with+Yamada-kun+at+Lv999+Vol+1+Manga"
	},
	{
		id: 50,
		title: "Fly Me to the Moon (Tonikaku Kawaii)",
		creator: "Kenjirō Hata",
		category: "Comedia Romántica",
		editorial: "Importación",
		totalVolumes: 31,
		status: "En publicación",
		salesBadge: "+5M copias vendidas",
		googleBooksQuery: "Fly Me to the Moon Vol. 1 Kenjiro Hata manga",
		buyUrl: "https://www.amazon.com/s?k=Fly+Me+to+the+Moon+Tonikaku+Kawaii+Vol+1+Manga"
	},
	{
		id: 51,
		title: "Berserk",
		creator: "Kentaro Miura",
		category: "Seinen",
		editorial: "Panini",
		totalVolumes: 42,
		status: "En publicación",
		salesBadge: "+60M copias vendidas",
		googleBooksQuery: "Berserk Vol. 1 Kentaro Miura manga",
		buyUrl: "https://www.amazon.com/s?k=Berserk+Vol+1+Manga"
	},
	{
		id: 52,
		title: "Vinland Saga",
		creator: "Makoto Yukimura",
		category: "Seinen",
		editorial: "Planeta",
		totalVolumes: 28,
		status: "En publicación",
		salesBadge: "+7M copias vendidas",
		googleBooksQuery: "Vinland Saga Vol. 1 Makoto Yukimura manga",
		buyUrl: "https://www.amazon.com/s?k=Vinland+Saga+Vol+1+Manga"
	},
	{
		id: 53,
		title: "Vagabond",
		creator: "Takehiko Inoue",
		category: "Seinen",
		editorial: "Ivrea",
		totalVolumes: 37,
		status: "Finalizado",
		salesBadge: "+82M copias vendidas",
		googleBooksQuery: "Vagabond Vol. 1 Takehiko Inoue manga",
		buyUrl: "https://www.amazon.com/s?k=Vagabond+Vol+1+Manga"
	},
	{
		id: 54,
		title: "Monster",
		creator: "Naoki Urasawa",
		category: "Seinen",
		editorial: "Planeta",
		totalVolumes: 18,
		status: "Finalizado",
		salesBadge: "+20M copias vendidas",
		googleBooksQuery: "Monster Vol. 1 Naoki Urasawa manga",
		buyUrl: "https://www.amazon.com/s?k=Monster+Naoki+Urasawa+Vol+1+Manga"
	},
	{
		id: 55,
		title: "Kingdom",
		creator: "Yasuhisa Hara",
		category: "Seinen",
		editorial: "Ivrea",
		totalVolumes: 75,
		status: "En publicación",
		salesBadge: "+110M copias vendidas",
		googleBooksQuery: "Kingdom Vol. 1 Yasuhisa Hara manga",
		buyUrl: "https://www.amazon.com/s?k=Kingdom+Yasuhisa+Hara+Vol+1+Manga"
	},
	{
		id: 56,
		title: "Tokyo Ghoul",
		creator: "Sui Ishida",
		category: "Seinen",
		editorial: "Norma",
		totalVolumes: 14,
		status: "Finalizado",
		salesBadge: "+47M copias vendidas",
		googleBooksQuery: "Tokyo Ghoul Vol. 1 Sui Ishida manga",
		buyUrl: "https://www.amazon.com/s?k=Tokyo+Ghoul+Vol+1+Manga"
	},
	{
		id: 57,
		title: "Goodnight Punpun (Oyasumi Punpun)",
		creator: "Inio Asano",
		category: "Seinen",
		editorial: "Norma",
		totalVolumes: 13,
		status: "Finalizado",
		salesBadge: "Clásico de culto Seinen",
		googleBooksQuery: "Goodnight Punpun Vol. 1 Inio Asano manga",
		buyUrl: "https://www.amazon.com/s?k=Goodnight+Punpun+Vol+1+Manga"
	},
	{
		id: 58,
		title: "20th Century Boys",
		creator: "Naoki Urasawa",
		category: "Seinen",
		editorial: "Planeta",
		totalVolumes: 22,
		status: "Finalizado",
		salesBadge: "+36M copias vendidas",
		googleBooksQuery: "20th Century Boys Vol. 1 Naoki Urasawa manga",
		buyUrl: "https://www.amazon.com/s?k=20th+Century+Boys+Vol+1+Manga"
	},
	{
		id: 59,
		title: "Dorohedoro",
		creator: "Q Hayashida",
		category: "Seinen",
		editorial: "Norma",
		totalVolumes: 23,
		status: "Finalizado",
		salesBadge: "Éxito Seinen internacional",
		googleBooksQuery: "Dorohedoro Vol. 1 Q Hayashida manga",
		buyUrl: "https://www.amazon.com/s?k=Dorohedoro+Vol+1+Manga"
	},
	{
		id: 60,
		title: "Golden Kamuy",
		creator: "Satoru Noda",
		category: "Seinen",
		editorial: "Milky Way",
		totalVolumes: 31,
		status: "Finalizado",
		salesBadge: "+27M copias vendidas",
		googleBooksQuery: "Golden Kamuy Vol. 1 Satoru Noda manga",
		buyUrl: "https://www.amazon.com/s?k=Golden+Kamuy+Vol+1+Manga"
	},
	{
		id: 61,
		title: "Witch Hat Atelier",
		creator: "Kamome Shirahama",
		category: "Seinen",
		editorial: "Milky Way",
		totalVolumes: 14,
		status: "En publicación",
		salesBadge: "+5.5M copias vendidas",
		googleBooksQuery: "Witch Hat Atelier Vol. 1 Kamome Shirahama manga",
		buyUrl: "https://www.amazon.com/s?k=Witch+Hat+Atelier+Vol+1+Manga"
	},
	{
		id: 62,
		title: "Pluto",
		creator: "Naoki Urasawa",
		category: "Seinen",
		editorial: "Planeta",
		totalVolumes: 8,
		status: "Finalizado",
		salesBadge: "+10M copias vendidas",
		googleBooksQuery: "Pluto Vol. 1 Naoki Urasawa manga",
		buyUrl: "https://www.amazon.com/s?k=Pluto+Naoki+Urasawa+Vol+1+Manga"
	},
	{
		id: 63,
		title: "Hellsing",
		creator: "Kouta Hirano",
		category: "Seinen",
		editorial: "Norma",
		totalVolumes: 10,
		status: "Finalizado",
		salesBadge: "Clásico acción oscura",
		googleBooksQuery: "Hellsing Vol. 1 Kouta Hirano manga",
		buyUrl: "https://www.amazon.com/s?k=Hellsing+Vol+1+Manga"
	},
	{
		id: 64,
		title: "Gantz",
		creator: "Hiroya Oku",
		category: "Seinen",
		editorial: "Panini",
		totalVolumes: 37,
		status: "Finalizado",
		salesBadge: "+24M copias vendidas",
		googleBooksQuery: "Gantz Vol. 1 Hiroya Oku manga",
		buyUrl: "https://www.amazon.com/s?k=Gantz+Vol+1+Manga"
	},
	{
		id: 65,
		title: "Blame!",
		creator: "Tsutomu Nihei",
		category: "Seinen",
		editorial: "Panini",
		totalVolumes: 10,
		status: "Finalizado",
		salesBadge: "Referente ciberpunk",
		googleBooksQuery: "Blame! Vol. 1 Tsutomu Nihei manga",
		buyUrl: "https://www.amazon.com/s?k=Blame+Tsutomu+Nihei+Vol+1+Manga"
	},
	{
		id: 66,
		title: "JoJo's Bizarre Adventure Parte 1: Phantom Blood",
		creator: "Hirohiko Araki",
		category: "Shōnen",
		editorial: "Ivrea",
		totalVolumes: 5,
		status: "Finalizado",
		salesBadge: "+120M copias franquicia",
		googleBooksQuery: "JoJo's Bizarre Adventure Part 1 Phantom Blood Vol. 1 manga",
		buyUrl: "https://www.amazon.com/s?k=JoJos+Bizarre+Adventure+Parte+1+Phantom+Blood+Vol+1+Manga"
	},
	{
		id: 67,
		title: "JoJo's Bizarre Adventure Parte 2: Battle Tendency",
		creator: "Hirohiko Araki",
		category: "Shōnen",
		editorial: "Ivrea",
		totalVolumes: 7,
		status: "Finalizado",
		salesBadge: "Clásico Shōnen Jump",
		googleBooksQuery: "JoJo's Bizarre Adventure Part 2 Battle Tendency Vol. 1 manga",
		buyUrl: "https://www.amazon.com/s?k=JoJos+Bizarre+Adventure+Parte+2+Battle+Tendency+Vol+1+Manga"
	},
	{
		id: 68,
		title: "JoJo's Bizarre Adventure Parte 3: Stardust Crusaders",
		creator: "Hirohiko Araki",
		category: "Shōnen",
		editorial: "Ivrea",
		totalVolumes: 16,
		status: "Finalizado",
		salesBadge: "Saga icónica Stands",
		googleBooksQuery: "JoJo's Bizarre Adventure Part 3 Stardust Crusaders Vol. 1 manga",
		buyUrl: "https://www.amazon.com/s?k=JoJos+Bizarre+Adventure+Parte+3+Stardust+Crusaders+Vol+1+Manga"
	},
	{
		id: 69,
		title: "JoJo's Bizarre Adventure Parte 4: Diamond Is Unbreakable",
		creator: "Hirohiko Araki",
		category: "Shōnen",
		editorial: "Ivrea",
		totalVolumes: 18,
		status: "Finalizado",
		salesBadge: "Favorito de fans JoJo",
		googleBooksQuery: "JoJo's Bizarre Adventure Part 4 Diamond Is Unbreakable Vol. 1 manga",
		buyUrl: "https://www.amazon.com/s?k=JoJos+Bizarre+Adventure+Parte+4+Diamond+Is+Unbreakable+Vol+1+Manga"
	},
	{
		id: 70,
		title: "JoJo's Bizarre Adventure Parte 5: Golden Wind",
		creator: "Hirohiko Araki",
		category: "Shōnen",
		editorial: "Ivrea",
		totalVolumes: 17,
		status: "Finalizado",
		salesBadge: "Superventas Italia",
		googleBooksQuery: "JoJo's Bizarre Adventure Part 5 Golden Wind Vol. 1 manga",
		buyUrl: "https://www.amazon.com/s?k=JoJos+Bizarre+Adventure+Parte+5+Golden+Wind+Vol+1+Manga"
	},
	{
		id: 71,
		title: "JoJo's Bizarre Adventure Parte 6: Stone Ocean",
		creator: "Hirohiko Araki",
		category: "Shōnen",
		editorial: "Ivrea",
		totalVolumes: 17,
		status: "Finalizado",
		salesBadge: "Cierre saga original",
		googleBooksQuery: "JoJo's Bizarre Adventure Part 6 Stone Ocean Vol. 1 manga",
		buyUrl: "https://www.amazon.com/s?k=JoJos+Bizarre+Adventure+Parte+6+Stone+Ocean+Vol+1+Manga"
	},
	{
		id: 72,
		title: "Dragon Ball",
		creator: "Akira Toriyama",
		category: "Shōnen",
		editorial: "Planeta",
		totalVolumes: 16,
		status: "Finalizado",
		salesBadge: "+260M copias vendidas",
		googleBooksQuery: "Dragon Ball Vol. 1 Akira Toriyama manga",
		buyUrl: "https://www.amazon.com/s?k=Dragon+Ball+Vol+1+Manga"
	},
	{
		id: 73,
		title: "Dragon Ball Z",
		creator: "Akira Toriyama",
		category: "Shōnen",
		editorial: "Planeta",
		totalVolumes: 26,
		status: "Finalizado",
		salesBadge: "Leyenda mundial Shōnen",
		googleBooksQuery: "Dragon Ball Z Vol. 1 Akira Toriyama manga",
		buyUrl: "https://www.amazon.com/s?k=Dragon+Ball+Z+Vol+1+Manga"
	},
	{
		id: 74,
		title: "Death Note",
		creator: "Tsugumi Ohba, Takeshi Obata",
		category: "Shōnen",
		editorial: "Norma",
		totalVolumes: 12,
		status: "Finalizado",
		salesBadge: "+30M copias vendidas",
		googleBooksQuery: "Death Note Vol. 1 Tsugumi Ohba Takeshi Obata manga",
		buyUrl: "https://www.amazon.com/s?k=Death+Note+Vol+1+Manga"
	},
	{
		id: 75,
		title: "Fullmetal Alchemist",
		creator: "Hiromu Arakawa",
		category: "Shōnen",
		editorial: "Norma",
		totalVolumes: 27,
		status: "Finalizado",
		salesBadge: "+80M copias vendidas",
		googleBooksQuery: "Fullmetal Alchemist Vol. 1 Hiromu Arakawa manga",
		buyUrl: "https://www.amazon.com/s?k=Fullmetal+Alchemist+Vol+1+Manga"
	},
	{
		id: 76,
		title: "Yu Yu Hakusho",
		creator: "Yoshihiro Togashi",
		category: "Shōnen",
		editorial: "Ivrea",
		totalVolumes: 19,
		status: "Finalizado",
		salesBadge: "+78M copias vendidas",
		googleBooksQuery: "Yu Yu Hakusho Vol. 1 Yoshihiro Togashi manga",
		buyUrl: "https://www.amazon.com/s?k=Yu+Yu+Hakusho+Vol+1+Manga"
	},
	{
		id: 77,
		title: "Saint Seiya (Los Caballeros del Zodiaco)",
		creator: "Masami Kurumada",
		category: "Shōnen",
		editorial: "Planeta",
		totalVolumes: 28,
		status: "Finalizado",
		salesBadge: "+50M copias vendidas",
		googleBooksQuery: "Saint Seiya Knights of the Zodiac Vol. 1 Masami Kurumada manga",
		buyUrl: "https://www.amazon.com/s?k=Saint+Seiya+Vol+1+Manga"
	},
	{
		id: 78,
		title: "Mashle: Magic and Muscles",
		creator: "Hajime Komoto",
		category: "Shōnen",
		editorial: "Norma",
		totalVolumes: 18,
		status: "Finalizado",
		salesBadge: "+10M copias vendidas",
		googleBooksQuery: "Mashle Magic and Muscles Vol. 1 Hajime Komoto manga",
		buyUrl: "https://www.amazon.com/s?k=Mashle+Magic+and+Muscles+Vol+1+Manga"
	},
	{
		id: 79,
		title: "Undead Unluck",
		creator: "Yoshifumi Tozuka",
		category: "Shōnen",
		editorial: "Panini",
		totalVolumes: 27,
		status: "Finalizado",
		salesBadge: "Éxito Shōnen Jump",
		googleBooksQuery: "Undead Unluck Vol. 1 Yoshifumi Tozuka manga",
		buyUrl: "https://www.amazon.com/s?k=Undead+Unluck+Vol+1+Manga"
	},
	{
		id: 80,
		title: "Noragami",
		creator: "Adachitoka",
		category: "Shōnen",
		editorial: "Norma",
		totalVolumes: 27,
		status: "Finalizado",
		salesBadge: "+8M copias vendidas",
		googleBooksQuery: "Noragami Stray God Vol. 1 Adachitoka manga",
		buyUrl: "https://www.amazon.com/s?k=Noragami+Vol+1+Manga"
	},
	{
		id: 81,
		title: "Jibaku Shounen Hanako-kun (Toilet-Bound Hanako-kun)",
		creator: "AidaIro",
		category: "Shōnen",
		editorial: "Ivrea",
		totalVolumes: 23,
		status: "En publicación",
		salesBadge: "+10M copias vendidas",
		googleBooksQuery: "Toilet-Bound Hanako-kun Vol. 1 AidaIro manga",
		buyUrl: "https://www.amazon.com/s?k=Toilet-Bound+Hanako-kun+Vol+1+Manga"
	},
	{
		id: 82,
		title: "Gachiakuta",
		creator: "Kei Urana",
		category: "Shōnen",
		editorial: "Norma",
		totalVolumes: 14,
		status: "En publicación",
		salesBadge: "Revelación Shōnen Magazine",
		googleBooksQuery: "Gachiakuta Vol. 1 Kei Urana manga",
		buyUrl: "https://www.amazon.com/s?k=Gachiakuta+Vol+1+Manga"
	},
	{
		id: 83,
		title: "Tougen Anki",
		creator: "Yura Urushibara",
		category: "Shōnen",
		editorial: "Distrito Manga",
		totalVolumes: 22,
		status: "En publicación",
		salesBadge: "+3M copias vendidas",
		googleBooksQuery: "Tougen Anki Vol. 1 Yura Urushibara manga",
		buyUrl: "https://www.amazon.com/s?k=Tougen+Anki+Vol+1+Manga"
	},
	{
		id: 84,
		title: "My Hero Academia: Vigilantes",
		creator: "Hideyuki Furuhashi, Betten Court",
		category: "Shōnen",
		editorial: "Planeta",
		totalVolumes: 15,
		status: "Finalizado",
		salesBadge: "Spin-off oficial U.A.",
		googleBooksQuery: "My Hero Academia Vigilantes Vol. 1 Hideyuki Furuhashi manga",
		buyUrl: "https://www.amazon.com/s?k=My+Hero+Academia+Vigilantes+Vol+1+Manga"
	},
	{
		id: 85,
		title: "Jujutsu Kaisen Modulo",
		creator: "Gege Akutami, Yuji Iwasaki",
		category: "Shōnen",
		editorial: "Importación",
		totalVolumes: 3,
		status: "En publicación",
		salesBadge: "Nueva serie Jump",
		googleBooksQuery: "Jujutsu Kaisen Modulo Vol. 1 Gege Akutami Yuji Iwasaki manga",
		buyUrl: "https://www.amazon.com/s?k=Jujutsu+Kaisen+Modulo+Vol+1+Manga"
	},
	{
		id: 86,
		title: "Baki (Grappler Baki)",
		creator: "Keisuke Itagaki",
		category: "Shōnen",
		editorial: "Ivrea",
		totalVolumes: 42,
		status: "Finalizado",
		salesBadge: "+100M copias vendidas",
		googleBooksQuery: "Baki Grappler Baki Vol. 1 Keisuke Itagaki manga",
		buyUrl: "https://www.amazon.com/s?k=Grappler+Baki+Vol+1+Manga"
	},
	{
		id: 87,
		title: "JoJo's Bizarre Adventure Parte 7: Steel Ball Run",
		creator: "Hirohiko Araki",
		category: "Seinen",
		editorial: "Ivrea",
		totalVolumes: 24,
		status: "Finalizado",
		salesBadge: "Obra maestra Seinen",
		googleBooksQuery: "Steel Ball Run JoJo Part 7 Vol. 1 Hirohiko Araki manga",
		buyUrl: "https://www.amazon.com/s?k=Steel+Ball+Run+Vol+1+Manga"
	},
	{
		id: 88,
		title: "JoJo's Bizarre Adventure Parte 8: JoJolion",
		creator: "Hirohiko Araki",
		category: "Seinen",
		editorial: "Ivrea",
		totalVolumes: 27,
		status: "Finalizado",
		salesBadge: "Top ventas Ultra Jump",
		googleBooksQuery: "JoJolion JoJo Part 8 Vol. 1 Hirohiko Araki manga",
		buyUrl: "https://www.amazon.com/s?k=JoJolion+Vol+1+Manga"
	},
	{
		id: 89,
		title: "JoJo's Bizarre Adventure Parte 9: The JOJOLands",
		creator: "Hirohiko Araki",
		category: "Seinen",
		editorial: "Ivrea",
		totalVolumes: 5,
		status: "En publicación",
		salesBadge: "Novedad Ultra Jump",
		googleBooksQuery: "The JOJOLands JoJo Part 9 Vol. 1 Hirohiko Araki manga",
		buyUrl: "https://www.amazon.com/s?k=The+JOJOLands+Vol+1+Manga"
	},
	{
		id: 90,
		title: "Oshi no Ko",
		creator: "Aka Akasaka, Mengo Yokoyari",
		category: "Seinen",
		editorial: "Ivrea",
		totalVolumes: 16,
		status: "Finalizado",
		salesBadge: "+20M copias vendidas",
		googleBooksQuery: "Oshi no Ko Vol. 1 Aka Akasaka Mengo Yokoyari manga",
		buyUrl: "https://www.amazon.com/s?k=Oshi+no+Ko+Vol+1+Manga"
	},
	{
		id: 91,
		title: "Akira",
		creator: "Katsuhiro Otomo",
		category: "Seinen",
		editorial: "Norma",
		totalVolumes: 6,
		status: "Finalizado",
		salesBadge: "Clásico histórico ciberpunk",
		googleBooksQuery: "Akira Vol. 1 Katsuhiro Otomo manga",
		buyUrl: "https://www.amazon.com/s?k=Akira+Vol+1+Katsuhiro+Otomo+Manga"
	},
	{
		id: 92,
		title: "One-Punch Man",
		creator: "ONE, Yusuke Murata",
		category: "Seinen",
		editorial: "Ivrea",
		totalVolumes: 32,
		status: "En publicación",
		salesBadge: "+30M copias vendidas",
		googleBooksQuery: "One-Punch Man Vol. 1 ONE Yusuke Murata manga",
		buyUrl: "https://www.amazon.com/s?k=One-Punch+Man+Vol+1+Manga"
	},
	{
		id: 93,
		title: "Kengan Ashura",
		creator: "Yabako Sandrovich, Daromeon",
		category: "Seinen",
		editorial: "Ivrea",
		totalVolumes: 27,
		status: "Finalizado",
		salesBadge: "Éxito artes marciales",
		googleBooksQuery: "Kengan Ashura Vol. 1 Yabako Sandrovich manga",
		buyUrl: "https://www.amazon.com/s?k=Kengan+Ashura+Vol+1+Manga"
	},
	{
		id: 94,
		title: "Shuumatsu no Valkyrie (Record of Ragnarok)",
		creator: "Shinya Umemura, Takumi Fukui, Ajichika",
		category: "Seinen",
		editorial: "Ivrea",
		totalVolumes: 24,
		status: "En publicación",
		salesBadge: "+18M copias vendidas",
		googleBooksQuery: "Record of Ragnarok Shuumatsu no Valkyrie Vol. 1 manga",
		buyUrl: "https://www.amazon.com/s?k=Record+of+Ragnarok+Vol+1+Manga"
	},
	{
		id: 95,
		title: "Los diarios de la boticaria (The Apothecary Diaries)",
		creator: "Natsu Hyuuga, Nekokurage",
		category: "Seinen",
		editorial: "Devir",
		totalVolumes: 15,
		status: "En publicación",
		salesBadge: "+38M copias vendidas",
		googleBooksQuery: "The Apothecary Diaries Vol. 1 Nekokurage manga",
		buyUrl: "https://www.amazon.com/s?k=The+Apothecary+Diaries+Vol+1+Manga"
	},
	{
		id: 96,
		title: "Solo Leveling",
		creator: "Chugong, DUBU",
		category: "Acción / Fantasía",
		editorial: "Norma",
		totalVolumes: 13,
		status: "En publicación",
		salesBadge: "Fenómeno mundial a color",
		googleBooksQuery: "Solo Leveling Vol. 1 Chugong DUBU manga manhwa",
		buyUrl: "https://www.amazon.com/s?k=Solo+Leveling+Vol+1+Manga"
	},
	{
		id: 97,
		title: "Sailor Moon (Bishōjo Senshi Sailor Moon)",
		creator: "Naoko Takeuchi",
		category: "Shōjo",
		editorial: "Norma",
		totalVolumes: 18,
		status: "Finalizado",
		salesBadge: "+46M copias vendidas",
		googleBooksQuery: "Sailor Moon Pretty Guardian Vol. 1 Naoko Takeuchi manga",
		buyUrl: "https://www.amazon.com/s?k=Sailor+Moon+Vol+1+Manga"
	}
];
export const CATALOG_SERIES_PACKS: Record<number, CatalogSeriesPack[]> = {
	2: [{
		editionName: "Pack Inicio (Tomos 1–3)",
		format: "Pack inicio · Lote 3 primeros tomos",
		searchQuery: "Jujutsu Kaisen Pack 1 2 3 manga",
		editorial: "Norma",
		pages: 576
	}],
	3: [{
		editionName: "Pack Inicio (Tomos 1–3)",
		format: "Pack inicio · Lote 3 primeros tomos",
		searchQuery: "Kimetsu no Yaiba Demon Slayer Pack 1 2 3 manga",
		editorial: "Norma",
		pages: 576
	}, {
		editionName: "Box Set Completo (Tomos 1–23)",
		format: "Box Set · Cofre colección completa",
		searchQuery: "Kimetsu no Yaiba Demon Slayer Box Set Completo manga",
		editorial: "Norma",
		pages: 4400
	}],
	4: [{
		editionName: "Pack Inicio (Tomos 1–3)",
		format: "Pack inicio · Lote 3 primeros tomos",
		searchQuery: "My Hero Academia Pack 1 2 3 manga",
		editorial: "Planeta",
		pages: 576
	}, {
		editionName: "Box Set 1 (Tomos 1–20)",
		format: "Box Set · Cofre coleccionista",
		searchQuery: "My Hero Academia Box Set 1 manga",
		editorial: "Planeta",
		pages: 3840
	}],
	5: [{
		editionName: "Pack Inicio (Edición doble 1–2)",
		format: "Pack inicio · Tomos dobles",
		searchQuery: "Tokyo Revengers Pack inicio manga",
		editorial: "Norma",
		pages: 384
	}],
	6: [{
		editionName: "Box Set Parte 1 (Tomos 1–11)",
		format: "Box Set · Cofre Saga Seguridad Pública",
		searchQuery: "Chainsaw Man Box Set 1-11 manga",
		editorial: "Norma",
		pages: 2112
	}],
	8: [{
		editionName: "Pack Inicio (Tomos 1–3)",
		format: "Pack inicio · Lote 3 primeros tomos",
		searchQuery: "Spy x Family Pack 1 2 3 manga",
		editorial: "Ivrea",
		pages: 588
	}],
	11: [{
		editionName: "Pack Inicio (Tomos 1–3)",
		format: "Pack inicio · Lote 3 primeros tomos",
		searchQuery: "Ataque a los Titanes Attack on Titan Pack inicio manga",
		editorial: "Norma",
		pages: 576
	}, {
		editionName: "Cofre / Box Set Temporada 1",
		format: "Box Set · Cofre coleccionista",
		searchQuery: "Attack on Titan Box Set Season 1 manga",
		editorial: "Norma",
		pages: 1152
	}],
	15: [{
		editionName: "Edición Bestseller / Remix",
		format: "Edición doble · Tomos recopilatorios",
		searchQuery: "Bleach Bestseller Remix manga",
		editorial: "Panini",
		pages: 520
	}, {
		editionName: "Box Set 1 (Tomos 1–21)",
		format: "Box Set · Cofre Sociedad de Almas",
		searchQuery: "Bleach Box Set 1 manga",
		editorial: "Panini",
		pages: 4032
	}],
	17: [{
		editionName: "Pack Inicio (Tomos 1–3)",
		format: "Pack inicio · Serie Super",
		searchQuery: "Dragon Ball Super Pack 1 2 3 manga",
		editorial: "Planeta",
		pages: 576
	}],
	38: [{
		editionName: "Pack Inicio (Tomos 1–3)",
		format: "Pack inicio · Lote 3 primeros tomos",
		searchQuery: "Kaguya-sama Love is War Pack manga",
		editorial: "Ivrea",
		pages: 576
	}],
	39: [{
		editionName: "Box Set Completo (Tomos 1–14)",
		format: "Box Set · Cofre colección completa",
		searchQuery: "The Quintessential Quintuplets Box Set manga",
		editorial: "Norma",
		pages: 2688
	}],
	53: [{
		editionName: "Edición Vizbig / Coleccionista (3 en 1)",
		format: "Ómnibus 3 en 1 · Gran formato",
		searchQuery: "Vagabond Vizbig 3 en 1 manga",
		editorial: "Ivrea",
		pages: 680
	}],
	54: [{
		editionName: "Edición Kanzenban (9 tomos)",
		format: "Kanzenban · Gran formato con páginas a color",
		searchQuery: "Monster Kanzenban Naoki Urasawa manga",
		editorial: "Planeta",
		pages: 416
	}],
	56: [{
		editionName: "Box Set Completo (Tomos 1–14)",
		format: "Box Set · Cofre colección completa",
		searchQuery: "Tokyo Ghoul Box Set 1-14 manga",
		editorial: "Norma",
		pages: 2800
	}, {
		editionName: "Tokyo Ghoul:re Box Set (1–16)",
		format: "Box Set · Cofre secuela completa",
		searchQuery: "Tokyo Ghoul re Box Set manga",
		editorial: "Norma",
		pages: 3200
	}],
	58: [{
		editionName: "Edición Kanzenban (11 tomos)",
		format: "Kanzenban · Edición definitiva",
		searchQuery: "20th Century Boys Kanzenban manga",
		editorial: "Planeta",
		pages: 416
	}],
	63: [{
		editionName: "Edición Coleccionista (Deluxe)",
		format: "Tapa dura · Edición Deluxe",
		searchQuery: "Hellsing Deluxe Edition manga",
		editorial: "Norma",
		pages: 640
	}],
	65: [{
		editionName: "Edición Master Edition (2 en 1)",
		format: "Gran formato · Edición definitiva",
		searchQuery: "Blame Master Edition manga",
		editorial: "Panini",
		pages: 400
	}],
	74: [{
		editionName: "Box Set Completo (Tomos 1–12 + 13)",
		format: "Box Set · Cofre colección completa",
		searchQuery: "Death Note Complete Box Set manga",
		editorial: "Norma",
		pages: 2500
	}, {
		editionName: "Black Edition (6 tomos dobles)",
		format: "Edición coleccionista · 2 en 1",
		searchQuery: "Death Note Black Edition manga",
		editorial: "Norma",
		pages: 390
	}],
	75: [{
		editionName: "Edición Kanzenban (18 tomos)",
		format: "Kanzenban · Gran formato páginas a color",
		searchQuery: "Fullmetal Alchemist Kanzenban manga",
		editorial: "Norma",
		pages: 280
	}, {
		editionName: "Box Set Completo (Tomos 1–27)",
		format: "Box Set · Cofre colección completa",
		searchQuery: "Fullmetal Alchemist Complete Box Set manga",
		editorial: "Norma",
		pages: 5200
	}],
	91: [{
		editionName: "Box Set 35º Aniversario (Tapa dura)",
		format: "Box Set · Cofre 6 volúmenes tapa dura",
		searchQuery: "Akira 35th Anniversary Box Set manga",
		editorial: "Norma",
		pages: 2100
	}],
	96: [{
		editionName: "Pack Inicio a Color (Tomos 1–3)",
		format: "Pack inicio · Edición a color",
		searchQuery: "Solo Leveling Pack 1 2 3 manga",
		editorial: "Norma",
		pages: 960
	}],
	97: [{
		editionName: "Eternal Edition (Gran formato)",
		format: "Edición coleccionista · Papel satinado",
		searchQuery: "Sailor Moon Eternal Edition manga",
		editorial: "Norma",
		pages: 300
	}]
};
export const CATALOG_SYNOPSES_ES: Record<number, string> = {
	1: "Monkey D. Luffy zarpa desde el East Blue con el sueño inquebrantable de reunir una tripulación leal, encontrar el legendario tesoro One Piece y convertirse en el Rey de los Piratas. Tras comer una fruta del diablo que vuelve su cuerpo de goma, recorre mares plagados de corsarios, almirantes de la Marina y reinos oprimidos junto a Zoro, Nami, Usopp y Sanji. Cada isla oculta secretos del Siglo Vacío, alianzas inesperadas y batallas épicas que elevan la aventura a una escala incomparable.",
	2: "Tras tragar un dedo maldito de Ryomen Sukuna para salvar a sus compañeros de club, el estudiante Yuji Itadori pasa a compartir su cuerpo con el rey de las maldiciones. Admitido en la Escuela Técnica de Hechicería de Tokio bajo la tutela de Satoru Gojo, debe aprender a controlar su energía maldita junto a Megumi Fushiguro y Nobara Kugisaki. Entre misiones de exorcismo y conspiraciones de espíritus ancestrales, cada combate pone a prueba el valor de la vida y el sacrificio.",
	3: "En el Japón de la era Taisho, el joven vendedor de carbón Tanjiro Kamado regresa a su hogar para descubrir que un demonio ha masacrado a su familia y ha transformado a su hermana menor, Nezuko, en una criatura sedienta de sangre. Negándose a abandonarla al comprobar que conserva parte de su humanidad, se entrena con rigor para ingresar en el Cuerpo de Cazadores de Demonios. Acompañado por Zenitsu e Inosuke, recorrerá el país enfrentando a las Doce Lunas Demoníacas en busca de una cura definitiva.",
	4: "En un mundo donde casi toda la humanidad desarrolla superpoderes llamados dones, Izuku Midoriya nace sin ninguna habilidad especial pese a soñar desde niño con proteger a los demás. Su determinación llama la atención del símbolo de la paz, All Might, quien decide confiarle el legendario poder del One For All para que ingrese en la exigente Academia U.A. Allí competirá junto a sus compañeros de la clase 1-A mientras la Liga de Villanos amenaza con derrumbar la sociedad heroica.",
	5: "Takemichi Hanagaki lleva una vida marcada por el fracaso hasta que descubre por las noticias que Hinata Tachibana, su único amor de la adolescencia, ha muerto en un conflicto de la banda Tokyo Manji. Al caer a las vías del tren despierta doce años en el pasado, descubriendo que puede alterar el futuro cambiando acontecimientos clave de su juventud. Sin fuerza física sobresaliente, su única arma será la obstinación para escalar en la peligrosa organización criminal y salvar a quienes quiere.",
	6: "Acorralado por las deudas heredadas de su padre, el joven Denji sobrevive cazando demonios junto a Pochita, un pequeño demonio motosierra que es su único amigo. Traicionado y asesinado por la yakuza, renace fusionado con el corazón de Pochita como Chainsaw Man y es reclutado a la fuerza por Makima en la división especial de Seguridad Pública. Entre cacerías sangrientas, compañeros impredecibles y deseos sorprendentemente cotidianos, descubre que su poder despierta la codicia de demonios temibles.",
	7: "Momo Ayase, estudiante de carácter decidido y nieta de una médium, cree firmemente en los fantasmas pero rechaza la existencia de extraterrestres, justo lo opuesto a su compañero obsesionado con lo oculto al que apodan Okarun. Para demostrar quién tiene razón visitan por separado lugares malditos y avistamientos ovni, desatando ambos fenómenos sobrenaturales a la vez. Entre abducciones, maldiciones veloces y batallas desbordantes de humor y dinamismo, tendrán que unir fuerzas para recuperar lo que perdieron.",
	8: "Para evitar el estallido de una guerra entre las naciones rivales de Westalis y Ostania, el agente secreto Twilight recibe la misión de infiltrarse en una prestigiosa academia formando una familia falsa en tiempo récord. Adopta a la pequeña telépata Anya y contrae matrimonio de conveniencia con Yor Briar, sin imaginar que su esposa es una letal asesina a sueldo. Cada uno oculta su verdadera identidad mientras intenta superar exámenes escolares, misiones encubiertas y cenas familiares llenas de enredos.",
	9: "Tras diez años de viaje que culminaron con la derrota del Rey Demonio junto al héroe Himmel, el sacerdote Heiter y el guerrero Eisen, el grupo se separa y el paso del tiempo alcanza a los compañeros mortales de la maga elfa Frieren. Conmovida por lo poco que llegó a conocerlos antes de su muerte, emprende una nueva travesía junto a la aprendiz Fern y el joven guerrero Stark rumbo a Aureole. Más que una historia de combates, es una reflexión serena sobre la memoria, el duelo y el valor de cada instante compartido.",
	10: "Taro Sakamoto fue la leyenda más temida del crimen organizado hasta que el amor lo llevó a retirarse, casarse y regentar una tranquila tienda de barrio con su familia. Aunque ha ganado peso y vive rodeado de rutinas pacíficas junto a su fiel empleado Shin, un millón de yenes de recompensa pone a docenas de asesinos profesionales tras su pista. Sin poder recurrir a métodos letales por promesa familiar, deberá neutralizar cada amenaza usando reflejos sobrehumanos y cualquier objeto cotidiano del supermercado.",
	11: "Durante más de un siglo, los restos de la humanidad han sobrevivido confinados tras tres gigantescas murallas concéntricas para resguardarse de los titanes, criaturas colosales que devoran personas sin motivo aparente. Cuando el Titán Colosal destruye el muro exterior y arrasa el distrito de Shiganshina, el joven Eren Jaeger jura exterminar hasta el último monstruo alistándose en el Cuerpo de Exploración junto a Mikasa y Armin. Tras cada expedición más allá de los muros se esconde una verdad política e histórica mucho más inquietante de lo que imaginaban.",
	12: "Criado en Isla Ballena creyendo que su padre había fallecido, el joven Gon Freecss descubre que Ging es un legendario Cazador de élite y decide presentarse al temible Examen del Cazador para seguir su rastro. En las pruebas entabla una profunda amistad con Killua, Kurapika y Leorio, enfrentándose a desafíos mortales, mafias y combates basados en el complejo sistema de energía Nen. Cada arco reinventa las reglas del juego con estrategias brillantes, dilemas morales y antagonistas inolvidables.",
	13: "Japón sufre constantes ataques de monstruos gigantes conocidos como kaijus, y mientras el Cuerpo de Defensa cosecha la gloria, Kafka Hibino trabaja limpiando los restos de las criaturas tras cada batalla. A los treinta y dos años siente que abandonó su promesa de luchar junto a su amiga de la infancia Mina Ashiro, hasta que un diminuto parásito lo transforma inesperadamente en el humanoide Kaiju n.º 8. Ocultando su identidad monstruosa mientras vuelve a presentarse a las pruebas oficiales, luchará por demostrar su lealtad desde dentro.",
	14: "Abandonados de bebés ante una humilde iglesia del Reino del Trébol, los huérfanos Asta y Yuno crecen como hermanos y eternos rivales con el mismo objetivo de convertirse en el próximo Rey Mago. Aunque todos en el reino nacen con afinidad mágica y Yuno posee un talento prodigioso, Asta carece por completo de mana y compensa esa carencia con un entrenamiento físico extenuante. El día que obtiene un misterioso grimorio de cinco hojas capaz de anular cualquier hechizo, inicia su ascenso junto a los excéntricos Caballeros Mágicos del Toro Negro.",
	15: "Ichigo Kurosaki es un estudiante de instituto con la habilidad innata de ver espíritus cuya vida da un vuelco cuando conoce a Rukia Kuchiki, una Segadora de Almas herida mientras perseguía a un monstruo llamado Hollow. Para salvar a su familia, Ichigo absorbe los poderes de Rukia y asume temporalmente la responsabilidad de purificar almas perdidas en la ciudad de Karakura. Lo que comienza como una guardia sobrenatural pronto lo arrastra hacia las intrigas de la Sociedad de Almas, el Hueco Mundo y guerras milenarias.",
	16: "En la Aldea Oculta de la Hoja, Naruto Uzumaki crece marginado y temido por los adultos porque en su interior permanece sellado el devastador Zorro de Nueve Colas que casi destruyó la villa al nacer. Para ser reconocido por todos, el joven ninja se propone alcanzar el título de Hokage mientras forma el Equipo 7 bajo el mando de Kakashi Hatake junto a Sasuke Uchiha y Sakura Haruno. Entre exámenes de ascenso, misiones peligrosas y la amenaza secreta de Akatsuki, forjará lazos capaces de cambiar el destino del mundo shinobi.",
	17: "Meses después de derrotar a Majin Buu y restaurar la paz en la Tierra, Son Goku trabaja en el campo mientras entrena en secreto para superar sus límites, pero el despertar de Bills, el Dios de la Destrucción, rompe la calma. La aparición de deidades cósmicas, guerreros de otros universos y el regreso de antiguos enemigos obliga a Goku y Vegeta a dominar transformaciones divinas bajo la guía de Whis. Desde el Torneo de Poder hasta sagas inéditas contra hechiceros galácticos, cada batalla amplía las fronteras del universo Dragon Ball.",
	18: "Un misterioso destello verde envuelve la Tierra y petrifica instantáneamente a toda la humanidad y las golondrinas, dejando que la naturaleza recupere el planeta durante tres mil setecientos años. Al despertar entre ruinas irreconocibles, el joven genio científico Senku Ishigami decide revivir la civilización desde la Edad de Piedra usando química, física e ingeniería junto a su fiel amigo Taiju. Frente a quienes desean construir un mundo nuevo por la fuerza bruta, Senku demuestra que el conocimiento acumulado es el mayor arma humana.",
	19: "Chihiro Rokuhira creció aprendiendo el oficio de herrero junto a su admirado padre Kunishige, forjador de seis katanas encantadas que pusieron fin a una guerra devastadora, hasta que una organización de hechiceros irrumpe en su hogar para robar las espadas y acabar con su vida. Guiado por un odio sereno que alimenta cada mañana, Chihiro empuña la séptima y secreta katana, Enten, para recuperar las armas robadas antes de que caigan en peores manos. Su cruzada combina acción estilizada con una oscura trama de clanes criminales.",
	20: "En la remota aldea montañosa de Higashikata, los gemelos Yuru y Asa desempeñan misteriosos papeles sagrados desde su nacimiento: él caza para el pueblo en plena armonía con la naturaleza mientras ella permanece recluida en una celda cumpliendo un antiguo rito. Cuando un comando armado irrumpe en busca de Asa y destruye la paz del lugar, Yuru despierta a dos deidades protectoras conocidas como Tsugai. Sumergido de golpe en una conspiración moderna llena de parejas espirituales rivales, deberá descubrir la verdad sobre su hermana y su pasado.",
	21: "Tras quedar eliminada en octavos de final del Mundial, la Federación Japonesa de Fútbol concluye que al país le falta un delantero egoísta capaz de decidir un partido por sí solo y pone en marcha el radical proyecto Blue Lock. Trescientos jóvenes atacantes quedan encerrados en unas instalaciones de máximo rendimiento dirigidas por el implacable Jinpachi Ego, donde perder significa despedirse para siempre de la selección nacional. Yoichi Isagi tendrá que superar a prodigios egoístas y reinventar su visión del juego para sobrevivir.",
	22: "Después de quedar fascinado por la figura del Pequeño Gigante en televisión, el entusiasta Shoyo Hinata jura convertirse en la estrella del voleibol pese a su baja estatura y a sufrir una humillante derrota en secundaria ante el tiránico colocador Tobio Kageyama. Al ingresar en el instituto Karasuno, descubre con asombro que su mayor rival ahora forma parte de su mismo equipo, un club en decadencia apodado los cuervos sin alas. Ambos deberán convertir su antagonismo en un ataque rápido letal para devolver al equipo a los torneos nacionales.",
	23: "Tras acumular cincuenta rechazos amorosos consecutivos, el impulsivo pandillero Hanamichi Sakuragi ingresa en el club de baloncesto de Shohoku únicamente para impresionar a Haruko Akagi, sin tener la menor idea de las reglas del deporte. Su porte atlético, su capacidad de salto prodigiosa y un orgullo inagotable pronto despiertan el interés del veterano capitán Akagi y chocan con el talento frío del novato Kaede Rukawa. Partido a partido, el autoproclamado genio pasa de calentar banquillo a ser pieza decisiva en la lucha por el campeonato nacional.",
	24: "Ashito Aoi es la estrella impulsiva e individualista de un modesto equipo escolar en la provincia de Ehime, hasta que una expulsión arruina su último torneo y destroza sus opciones de seguir jugando al más alto nivel. Sin embargo, su extraordinaria visión panorámica del campo capta la atención de Tatsuya Fukuda, entrenador de la cantera juvenil del club profesional Tokio City Esperion. Tras mudarse a la capital y chocar con compañeros técnicamente muy superiores, Ashito descubre lo que exige realmente convertirse en futbolista profesional.",
	25: "Víctima diaria de abusos en el instituto por ayudar en el negocio pesquero de su madre, el tímido Ippo Makunouchi es rescatado por el temible boxeador profesional Mamoru Takamura, quien le presta unos guantes para desahogar su frustración. Al descubrir una pegada natural demoledora y quedar cautivado por la pregunta de qué significa ser fuerte, Ippo decide entrenar en el gimnasio Kamogawa. Entre combates agotadores, rivales carismáticos y humor de vestuario, cada asalto exige disciplina y coraje sobre el cuadrilátero.",
	26: "Para Tsubasa Ozora el balón es su mejor amigo desde que le salvó la vida de pequeño, y su sueño es jugar algún día en Brasil mientras conquista campeonatos en Japón. Al mudarse a la ciudad de Nankatsu conoce a Roberto Hongo, antigua gloria brasileña, y desafía al imbatible portero Genzo Wakabayashi en un duelo que reúne a toda la escuela. Junto a compañeros leales como Taro Misaki, liderará al equipo juvenil frente a rivales tan poderosos como Kojiro Hyuga y Jun Misugi.",
	27: "Daigo Shigeno carga desde niño con el enorme peso de ser el hijo del legendario lanzador Goro Shigeno, sintiendo que jamás podrá estar a la altura del apellido ni dominar el montículo como su padre. Aunque llega a abandonar el béisbol por frustración, la llegada del prodigioso receptor Hikaru Sato —hijo del gran rival y amigo de su padre— reaviva su pasión por el deporte. Decidido a encontrar su propio camino como receptor y líder del equipo, inicia una nueva etapa llena de esfuerzo y superación.",
	28: "Tras conquistar cuatro torneos consecutivos en Estados Unidos bajo la estricta enseñanza de su excéntrico padre, el joven prodigio de doce años Ryoma Echizen regresa a Japón para matricularse en la prestigiosa escuela Seigaku. Su actitud confiada irrita enseguida a los jugadores veteranos del club de tenis, pero su repertorio técnico, su juego zurdo impredecible y su capacidad de adaptación pronto lo convierten en un titular indispensable. Junto al capitán Kunimitsu Tezuka y sus compañeros, buscará el título nacional por equipos.",
	29: "El entusiasta lanzador zurdo Eijun Sawamura fracasa en su último torneo de secundaria rural cuando una jugada errónea sella la derrota de sus mejores amigos, aunque su estilo de lanzamiento natural y lleno de efecto llama la atención de la cazatalentos Rei Takashima. Invitado a visitar la elitista preparatoria Seido en Tokio, conoce al brillante y mordaz receptor Kazuya Miyuki y decide aceptar la beca para llegar al mítico estadio Koshien. Allí competirá por un puesto titular frente a decenas de promesas ambiciosas.",
	30: "En el instituto Teiko reinó una plantilla invencible conocida como la Generación de los Milagros, cinco astros que tomaron caminos distintos tras graduarse acompañados por el rumor de un sexto jugador fantasma al que nadie lograba recordar. Tetsuya Kuroko, carente de físico sobresaliente pero maestro en desviar la atención mediante pases invisibles, se inscribe en el joven club de Seirin junto al impetuoso Taiga Kagami. Juntos unirán sombra y luz para derrotar uno a uno a los antiguos prodigios del país.",
	31: "Sakamichi Onoda es un tímido aficionado al anime que sueña con reabrir el club cultural de su instituto, y cada semana recorre noventa kilómetros hasta Akihabara montado en una pesada bicicleta urbana para ahorrar dinero en transporte. Su resistencia insólita asombra al ciclista de élite Shunsuke Imaizumi y al velocista Shokichi Naruko, quienes lo convencen de sumarse al club competitivo de Sohoku. Descubriendo el compañerismo y la táctica en equipo, Onoda aprenderá a escalar puertos de montaña en el exigente Intercolegial.",
	32: "Acostumbrado desde la infancia a esquivar a los matones de su barrio haciendo recados a toda velocidad, el menudo y asustadizo Sena Kobayakawa entra al instituto deseando pasar desapercibido como secretario del equipo de fútbol americano. Sin embargo, el maquiavélico capitán Yoichi Hiruma detecta al instante sus piernas explosivas y lo obliga a jugar como corredor estrella bajo una visera oscura y el seudónimo Eyeshield 21. Junto a un elenco excéntrico, los Deimon Devil Bats perseguirán el sueño imposible del Christmas Bowl.",
	33: "A pesar de no superar el metro cincuenta de estatura, Sora Kurumatani hereda de su madre una pasión inagotable por el baloncesto y entra al instituto Kuzuryu decidido a competir en serio desde el primer día. Para su decepción, el club está tomado por pandilleros sin interés alguno en entrenar liderados por los temidos hermanos Hanazono. Gracias a su tenacidad contagiosa y a un lanzamiento exterior infalible, Sora logra encender de nuevo la llama competitiva de todo el vestuario.",
	34: "Tsukasa Akeuraji empezó demasiado tarde en el patinaje artístico como para alcanzar la élite individual y sobrevive aceptando pequeños papeles en espectáculos sobre hielo, hasta que conoce a Inori Yuitsuka en una pista local. Aunque la niña ha crecido sintiéndose inferior a todos y sin apoyo familiar, su determinación oculta conmueve a Tsukasa, que decide convertirse en su entrenador a tiempo completo. Juntos desafiarán los prejuicios y la feroz competencia nacional rumbo al oro olímpico.",
	35: "En secundaria, el lanzador Haruka Kiyomine y el astuto receptor Kei Kaname formaron una batería invencible tan temida que destruyó las ilusiones de decenas de jóvenes promesas, incluida la de muchos futuros rivales. Al graduarse rechazan inexplicablemente todas las becas de élite para matricularse en el modesto instituto público Kotesashi, que ni siquiera cuenta con club de béisbol. El motivo es impactante: Kaname ha sufrido una amnesia que borró todos sus recuerdos del deporte y devolvió su mentalidad a la de un novato despreocupado.",
	36: "Taiki Inomata, integrante entusiasta aunque irregular del club masculino de bádminton en el instituto Eimei, llega cada mañana al gimnasio al alba con el secreto aliciente de observar entrenar a Chinatsu Kano, la estrella admirada del equipo de baloncesto. Un giro inesperado en las circunstancias familiares de ambos hace que Chinatsu termine viviendo bajo el mismo techo que Taiki mientras se prepara para el torneo nacional. Decidido a estar a la altura de sus sueños, Taiki se esforzará por clasificarse también a los nacionales.",
	37: "Rintaro Tsumugi es un joven de aspecto imponente y mirada severa por el que casi todos lo juzgan en Chidori, un instituto masculino con fama de conflictivo, aunque en realidad tiene un corazón amable y ayuda cada día en la pastelería de sus padres. Una tarde atiende a Kaoruko Waguri, una clienta encantadora de apetito voraz que no siente ningún miedo hacia él, hasta que descubre que asiste a la elitista academia vecina Kikyo, cuyos muros separan dos mundos enfrentados. Su amistad florece rompiendo barreras sociales y prejuicios.",
	38: "En la elitista Academia Shuchiin, la brillante vicepresidenta Kaguya Shinomiya y el impecable presidente Miyuki Shirogane forman el tándem más admirado del consejo estudiantil, aunque ambos albergan un orgullo descomunal. Enamorados en secreto el uno del otro, consideran que declararse primero equivaldría a declararse inferior y convertirse en el perdedor de la relación. Así comienza una desternillante guerra psicológica cotidiana repleta de trampas ingeniosas, malentendidos e intervenciones caóticas de Chika Fujiwara.",
	39: "Aunque destaca con las mejores notas de su curso, Futaro Uesugi vive al borde de la pobreza junto a su padre y su hermana pequeña, motivo por el que acepta de inmediato un trabajo muy bien remunerado como tutor particular. Su alegría dura poco al comprobar que sus alumnas son cinco hermanas quintillizas idénticas —Ichika, Nino, Miku, Yotsuba e Itsuki Nakano— que detestan estudiar y acumulan suspensos. Con paciencia y cercanía irá ganándose la confianza de cada una, sabiendo desde el inicio que una de ellas será su esposa.",
	40: "Desde su primer día en el instituto Itan, Shoko Komi cautiva a compañeros y profesores con una belleza serena que todos confunden con frialdad distante, cuando en realidad padece un trastorno severo de ansiedad comunicativa que la paraliza al hablar. Solo el ordinario Hitohito Tadano descubre su secreto en la pizarra del aula y decide convertirse en su primer amigo para ayudarla a cumplir su mayor meta: hacer cien amigos antes de graduarse. Cada nuevo conocido suma humor tierno y empatía a su evolución.",
	41: "Reservado y marcado por el trauma de un comentario infantil sobre su afición, Wakana Gojo dedica su vida a perfeccionar el arte de confeccionar muñecas tradicionales Hina junto a su abuelo, manteniéndose aislado de sus compañeros. Su mundo cambia cuando la deslumbrante y popular gyaru Marin Kitagawa lo descubre en el aula de costura y le confiesa su pasión secreta por el cosplay. Entre medidas, telas, pelucas y convenciones, nace una complicidad tan luminosa como inspiradora.",
	42: "Devastado tras ser abandonado por su primera novia después de apenas un mes, el universitario Kazuya Kinoshita recurre impulsivamente a una aplicación para contratar una cita con Chizuru Mizuhara, una joven encantadora y aparentemente perfecta. Indignado tras descubrir que su trato afectuoso forma parte del servicio profesional, decide darle una segunda oportunidad que se complica cuando ambos terminan en el mismo hospital junto a sus respectivas abuelas. Para proteger las ilusiones familiares, fingen mantener un noviazgo real lleno de enredos.",
	43: "Kyoko Hori brilla en clase como una estudiante responsable, popular y sociable, mientras oculta en casa que dedica todas sus tardes a cuidar de su hermano menor y gestionar las tareas del hogar sin maquillaje ni glamour. Por su parte, Izumi Miyamura parece un chico sombrío y solitario en el aula, pero fuera del instituto luce múltiples piercings, tatuajes y un carácter dulce y atento. Cuando el destino cruza ambos mundos por casualidad, surge una relación cálida que transforma sus rutinas y amistades.",
	44: "Tras sufrir el rechazo de su anterior pareja al descubrir su faceta de fujoshi apasionada por el manga y el anime, Narumi Momose cambia de empresa decidida a ocultar por completo sus aficiones otaku en la oficina. Allí se reencuentra por sorpresa con Hirotaka Nifuji, un viejo amigo de la infancia y jugador empedernido que no tarda en delatar su secreto durante la pausa para comer. Convencida por la lógica práctica de Hirotaka, inician un noviazgo adulto donde compartir videojuegos, eventos y complicaciones laborales sin máscaras.",
	45: "Sawako Kuronuma anhela hacer amigos y ayudar a los demás, pero su cabellera negra, su palidez y su timidez extrema hacen que todos la comparen con la protagonista de The Ring y corran rumores absurdos sobre maldiciones. La única persona que la trata con total naturalidad es Shota Kazehaya, el chico más querido y luminoso de la clase, cuya sonrisa sincera anima a Sawako a dar pasos valientes. Poco a poco descubrirá la amistad verdadera con Yano y Yoshida mientras sus sentimientos por Kazehaya crecen.",
	46: "Kyotaro Ichikawa es un estudiante de secundaria solitario e introspectivo que pasa los recreos en la enfermería leyendo enciclopedias oscuras y convencido de despreciar a los populares de su clase, especialmente a la radiante modelo Anna Yamada. Sin embargo, al observarla a solas devorar dulces en secreto y tropezar con una torpeza entrañable, sus prejuicios se deshacen y nace una preocupación sincera por proteger su tranquilidad. Lo que empieza como observación distante evoluciona en un primer amor lleno de matices dulces y cotidianos.",
	47: "Naoto Hachioji es un tímido estudiante de segundo año apasionado por el dibujo que solo encuentra paz refugiándose en la biblioteca o el aula de arte para trabajar en su manga propio. Esa calma desaparece el día que sus páginas caen al suelo frente a Hayase Nagatoro, una alumna de primer curso tan mordaz como enérgica que encuentra irresistible provocarlo hasta hacerlo llorar de vergüenza. Detrás de sus constantes burlas y retos diarios se esconde un afecto genuino que impulsa a Naoto a ganar confianza.",
	48: "Para Nishikata, asistir a clase se ha convertido en un duelo de honor con una sola regla: quien se sonroja pierde, y su compañera de pupitre Takagi lleva la ventaja absoluta desde el primer día. Convencido de haber ideado por fin la trampa perfecta para devolverle todas las bromas acumuladas, cae invariablemente en las ingeniosas deducciones de Takagi, que siempre parece leer sus pensamientos con una sonrisa serena. Entre paseos de regreso a casa y apuestas inocentes, crece una complicidad inconfundible.",
	49: "Después de que su novio la abandone por otra jugadora dentro del MMORPG que compartían cada noche, la universitaria Akane Kinoshita desahoga su rabia cazando monstruos sin descanso hasta toparse con el miembro más frío de su gremio: Yamada. Durante un evento presencial del videojuego, Akane sufre una caída cómica y reconoce al instante al jugador detrás del avatar, un atractivo estudiante de instituto tan brillante en los juegos como torpe en las relaciones. Poco a poco, la distancia se acorta entre partidas y cafés.",
	50: "Nasa Yuzaki sufrió toda su infancia las bromas por un nombre que suena a agencia espacial y se propuso demostrar su brillantez con calificaciones perfectas, hasta que una noche nevada queda fascinado al instante por una misteriosa joven al otro lado de la calle. Tras ser atropellado al cruzar para hablarle, Tsukasa le salva la vida y acepta salir con él con una única condición: que se casen primero. Años después cumple su palabra tocando a su puerta para comenzar un matrimonio tan tierno como enigmático.",
	51: "Marcado por una infancia brutal entre mercenarios y portador del estigma que atrae a las criaturas de la noche, el guerrero solitario Guts recorre un oscuro mundo medieval armado con la colosal espada Matadragones. Impulsado por una sed de venganza implacable contra Griffith y los apóstoles de la Mano de Dios tras el cataclismo del Eclipse, lucha noche tras noche al borde de la locura. En su travesía, nuevos compañeros como Puck, Farnese o Schierke pondrán a prueba si aún queda redención más allá de la ira.",
	52: "Criado escuchando relatos sobre una tierra fértil y pacífica llamada Vinland, el joven islandés Thorfinn ve derrumbarse su infancia cuando el astuto jefe mercenario Askeladd asesina a su padre Thors durante una emboscada. Cegado por el odio, crece dentro de la misma banda vikinga realizando misiones suicidas en la invasión de Inglaterra con el único propósito de ganar un duelo justo contra el asesino. Tras el derrumbe de su venganza, comprenderá el verdadero peso de la espada y buscará construir una sociedad sin esclavitud ni guerra.",
	53: "Tras sobrevivir de milagro al bando perdedor en la sangrienta batalla de Sekigahara junto a su amigo Matahachi, el impetuoso Shinmen Takezo huye perseguido por las autoridades y despreciado como una bestia peligrosa en su propia aldea. Capturado y redimido por el monje Takuan, renace bajo el nombre de Miyamoto Musashi decidido a recorrer Japón desafiando a las escuelas de esgrima más prestigiosas. Cada duelo contra maestros como Sasaki Kojiro no solo mide su filo, sino la búsqueda espiritual del camino del guerrero.",
	54: "En la Alemania de finales de los años ochenta, el brillante neurocirujano japonés Kenzo Tenma arriesga su prometedora carrera profesional desobedeciendo órdenes del hospital para operar primero a un niño herido de bala en lugar de un político influyente. Nueve años después, una cadena de asesinatos meticulosos revela la espeluznante verdad: aquel pequeño llamado Johan Liebert se ha convertido en un manipulador psicópata sin igual. Atormentado por la culpa, Tenma abandona la medicina para seguir su rastro por toda Europa.",
	55: "Durante el convulso periodo de los Reinos Combatientes en China, el huérfano de guerra Xin sueña junto a su inseparable amigo Piao con escapar de la servidumbre alcanzando la gloria como grandes generales en el campo de batalla. Cuando Piao muere protegiendo al joven rey destronado Ying Zheng —quien comparte su rostro—, Xin une su destino al del monarca para recuperar el trono de Qin y conquistar los siete estados rivales. Estrategia militar a gran escala, duelos colosales y ambición política definen cada campaña.",
	56: "En un Tokio asediado por ghouls, seres de apariencia humana que únicamente pueden alimentarse de carne humana, el apacible universitario Ken Kaneki sobrevive de milagro al ataque de su cita gracias a un trasplante de órganos de emergencia. Al despertar descubre con horror que ha heredado la naturaleza ghoul y que la comida normal ahora le provoca náuseas insoportables. Acogido por los trabajadores de la cafetería Anteiku, deberá sobrevivir oculto entre dos mundos irreconciliables sin perder su humanidad.",
	57: "A través de la desconcertante decisión artística de dibujar a su protagonista y a su familia como simples pájaros caricaturescos en medio de escenarios hiperrealistas, la obra sigue a Punpun Onodera desde sus últimos años de primaria hasta la vida adulta. Lo que comienza como una mirada curiosa al primer amor infantil por Aiko Tanaka y a las excentricidades escolares deriva en un retrato descarnado de la depresión, los hogares rotos y el aislamiento urbano. Pocas obras capturan con tanta crudeza las heridas invisibles de crecer.",
	58: "Kenji Endo lleva una vida rutinaria regentando la tienda familiar junto a su sobrina Kanna, muy lejos de los días en que él y sus amigos fantaseaban en un descampado con salvar el mundo de una organización malvada inventada en un cuaderno de juegos. Todo cambia en 1997 cuando descubre un extraño símbolo en la muerte de un antiguo compañero y comprueba que un misterioso líder conocido como Amigo está ejecutando literalmente las profecías apocalípticas infantiles. Décadas de recuerdos olvidados serán la única clave para detener la catástrofe.",
	59: "En la sombría y contaminada metrópoli conocida como Hole, los habitantes viven a merced de los hechiceros de otra dimensión que atraviesan puertas mágicas para probar sus poderes sobre víctimas indefensas. Caiman, un hombre gigantesco con cabeza de reptil que perdió por completo la memoria, caza magos junto a su letal amiga Nikaido y devora sus cabezas para que un hombre misterioso en su garganta identifique al culpable de su maldición. Humor grotesco, amistad inquebrantable y caos visual convierten cada capítulo en una experiencia única.",
	60: "Saichi Sugimoto, veterano con cicatrices de la guerra ruso-japonesa apodado el Inmortal por su feroz instinto de supervivencia, llega a los bosques nevados de Hokkaido buscando oro para ayudar a la viuda de un camarada caído. Allí descubre el rumor de un tesoro ainu robado cuyo mapa fue tatuado sobre las espaldas de veinticuatro peligrosos convictos fugados de la prisión de Abashiri. Aliado con la inteligente joven ainu Asirpa, competirá contra militares renegados y viejos samuráis mientras disfruta del folclore y la gastronomía local.",
	61: "Desde que compró un misterioso libro y una varita a un vendedor ambulante de niña, Coco sueña con dominar la magia pese a haber nacido sin talento innato en un mundo donde solo unos pocos elegidos pueden ser hechiceros. Un trágico accidente al copiar un símbolo prohibido convierte a su madre en piedra y revela el secreto mejor guardado del gremio mágico: cualquiera puede conjurar trazando los círculos con tinta especial. Rescatada por el maestro Qifrey, ingresará en su taller para aprender el oficio y encontrar cómo salvar a su madre.",
	62: "En un futuro donde humanos y robots avanzados conviven amparados por leyes estrictas, el inspector robot Gesicht de Europol investiga una serie de crímenes imposibles cometidos contra máquinas con apariencia humana y sus aliados. Todas las pistas conducen hacia un objetivo espeluznante: alguien está destruyendo sistemáticamente a los siete robots más poderosos del planeta, incluido el inocente Atom. Reimaginando un arco clásico de Osamu Tezuka en clave de thriller adulto, explora la conciencia, el odio y la memoria.",
	63: "Durante generaciones, la organización secreta británica Hellsing ha protegido al país de horrores sobrenaturales bajo las órdenes implacables de su actual líder, Integra Fairbrook Wingates Hellsing. Su arma definitiva es Alucard, un vampiro ancestral tan poderoso como sádico que obedece por lealtad personal mientras extermina hordas de no muertos con armamento de calibre descomunal. Cuando una facción fanática del Vaticano y los restos ocultos de un ejército nazi desatan el apocalipsis sobre Londres, nadie saldrá ileso.",
	64: "Tras morir arrollados por un tren del metro de Tokio intentando rescatar a un vagabundo, los estudiantes Kei Kurono y Masaru Kato no despiertan en el más allá, sino en un apartamento cerrado frente a una enigmática esfera negra llamada Gantz. Armados con trajes ajustados que multiplican su fuerza y rifles futuristas, son teletransportados sin previo aviso a calles desiertas para exterminar letales alienígenas antes de que termine la cuenta atrás. Sobrevivir exige frialdad extrema, trabajo en equipo y sumar cien puntos para elegir libertad o resurrección.",
	65: "En un futuro tan remoto que la humanidad ha olvidado su origen, el silencioso Killy asciende interminablemente a través de la Megaestructura, una ciudad cibernética colosal y laberíntica que no deja de crecer sin control y cuyas dimensiones abarcan sistemas enteros. Armado con una pistola emisora de gravitones capaz de perforar kilómetros de acero, esquiva a las implacables salvaguardas digitales y a criaturas sintéticas hostiles. Su única misión es localizar a un humano vivo que conserve intacto el Gen de Terminal de Red para detener la expansión.",
	66: "En la Inglaterra victoriana de finales del siglo XIX, el joven aristócrata Jonathan Joestar ve alterada su apacible vida cuando su padre adopta a Dio Brando, un ambicioso muchacho decidido a arrebatarle su herencia y su orgullo. Todo escala hacia el horror sobrenatural cuando Dio descubre el poder maldito de una antigua Máscara de Piedra capaz de convertir a los humanos en vampiros inmortales. Para detenerlo, Jonathan deberá dominar la ancestral técnica marcial del Hamon junto a su mentor Will A. Zeppeli.",
	67: "Cincuenta años después de los sucesos en Inglaterra, el ingenioso e impulsivo Joseph Joestar —nieto de Jonathan— descubre que las Máscaras de Piedra tienen creadores mucho más antiguos y temibles: los Hombres del Pilar. Despertados tras milenios de letargo, Wamuu, Esidisi y Cars buscan la Piedra Roja de Aja para conquistar el sol y volverse seres definitivos. En una carrera contrarreloj por Europa junto a Caesar Zeppeli y la maestra Lisa Lisa, Joseph demostrará que la astucia vale tanto como la fuerza.",
	68: "En 1987, el estudiante japonés Jotaro Kujo descubre que ha despertado una misteriosa manifestación espiritual llamada Stand, coincidiendo con el regreso de Dio Brando desde las profundidades del océano. Al quedar la madre de Jotaro al borde de la muerte por una maldición ligada al despertar de Dio, Jotaro, Joseph Joestar, Avdol, Kakyoin y Polnareff emprenden una travesía de cincuenta días desde Tokio hasta El Cairo. Cada escala oculta sicarios con poderes impredecibles antes del duelo final contra The World.",
	69: "Ambientada en 1999 en la aparentemente tranquila ciudad costera de Morioh, esta entrega sigue a Josuke Higashikata, hijo ilegítimo de Joseph Joestar y poseedor del Stand Crazy Diamond, capaz de restaurar cualquier objeto o herida. Lo que comienza como una investigación junto a Jotaro sobre un arco y flecha que otorga Stands deriva en la caza de un meticuloso asesino en serie que vive oculto entre los vecinos. Misterio cotidiano, humor excéntrico y tensión psicológica definen esta saga.",
	70: "En la Nápoles de 2001, el joven Giorno Giovanna —portador del Stand Gold Experience que infunde vida— sueña con ascender dentro de la organización mafiosa Passione para erradicar el tráfico de drogas que destruye las calles. Tras unirse al escuadrón liderado por Bruno Bucciarati, acepta la peligrosa misión de escoltar a la hija del jefe mientras descubre la traición que se esconde en la cúpula de la mafia. Estrategias letales y combates de ritmo vertiginoso marcan cada paso hacia la cima.",
	71: "En Florida, en el año 2011, Jolyne Cujoh —hija de Jotaro Kujo— cae en una trampa legal y es condenada a quince años en la prisión de máxima seguridad Green Dolphin Street. Al tocar un amuleto heredado de su padre despierta su Stand Stone Free y descubre que el capellán Enrico Pucci pretende ejecutar el plan secreto de Dio para reiniciar el universo. Junto a Ermes, Foo Fighters, Weather Report y Anasui, luchará por sobrevivir dentro y fuera de la cárcel antes de que el tiempo se acelere.",
	72: "En las montañas solitarias vive Son Goku, un niño increíblemente fuerte con cola de mono que posee la esfera de cuatro estrellas como último recuerdo de su abuelo. Su destino cambia cuando conoce a la brillante inventora Bulma, quien recorre el mundo buscando las siete Esferas del Dragón capaces de invocar al dragón sagrado Shenlong y conceder cualquier deseo. Entre entrenamientos con el Maestro Roshi, torneos de artes marciales y el ejército de la Patrulla Roja, Goku forja una amistad legendaria.",
	73: "Cinco años después de vencer a Piccolo en el Torneo Mundial, la calma en la Tierra se quiebra con la llegada del guerrero espacial Raditz, revelando el verdadero origen saiyajin de Son Goku. Para defender el planeta de amenazas cada vez mayores, Goku, Gohan, Piccolo y Vegeta deberán superar sus límites enfrentándose al tirano galáctico Freezer en Namek, a los letales androides y Cell, y al devastador Majin Buu. Transformaciones legendarias y batallas titánicas definieron el género shōnen para siempre.",
	74: "El brillante y desencantado estudiante Light Yagami encuentra por casualidad un cuaderno negro llamado Death Note, arrojado al mundo humano por el shinigami Ryuk, con una regla escalofriante: cualquiera cuyo nombre sea escrito en sus páginas morirá. Decidido a purgar el mundo de criminales bajo la identidad de Kira, pronto atrae la atención del enigmático detective L, único capaz de acorralarlo intelectualmente. Comienza así un duelo mental implacable donde cada movimiento, coartada y deducción puede resultar mortal.",
	75: "Tras perder a su madre siendo niños, los hermanos Edward y Alphonse Elric intentan resucitarla mediante el tabú supremo de la alquimia: la transmutación humana, pagando un precio devastador en el proceso. Edward pierde una pierna y un brazo, mientras el alma de Alphonse queda fijada a una enorme armadura metálica sin cuerpo propio. Convertidos en Alquimistas Estatales, recorren el país de Amestris en busca de la legendaria Piedra Filosofal mientras destapan una conspiración militar que amenaza a toda la nación.",
	76: "El conflictivo adolescente Yusuke Urameshi muere atropellado al salvar impulsivamente a un niño pequeño, un gesto tan inesperado que ni siquiera el Mundo Espiritual había previsto su fallecimiento. Tras superar una prueba de resurrección y obtener una segunda oportunidad como Detective Espiritual, deberá resolver crímenes demoníacos junto a Kuwabara, Kurama y Hiei. Desde el inolvidable Torneo Oscuro hasta las fronteras del Makai, combina acción sobrenatural, estrategia táctica y carisma clásico.",
	77: "Inspirado en la mitología griega, sigue al huérfano Seiya tras regresar de Grecia portando la sagrada Armadura de Bronce de Pegaso para participar en el Torneo Galáctico junto a otros jóvenes guerreros. Pronto descubren que Saori Kido es la reencarnación de la diosa Atenea y que fuerzas corruptas del Santuario conspiran para asesinarla y dominar la Tierra. Elevando su Cosmos al límite junto a Shiryu, Hyoga, Shun e Ikki, atravesarán las Doce Casas del Zodiaco, Asgard, Poseidón y el Inframundo de Hades.",
	78: "En un mundo donde la magia lo es todo y el estatus social se mide por las marcas faciales que indican poder mágico, Mash Burnedead nace completamente incapaz de lanzar un solo hechizo. Para proteger su tranquila vida en el bosque junto a su padre adoptivo tras ser descubierto por las autoridades, decide ingresar en la elitista Academia de Magia Easton y convertirse en Visionario Divino. Armado únicamente con músculos descomunales y su pasión por los profiteroles, pulveriza cada duelo mágico a pura fuerza física.",
	79: "Cansada de provocar la muerte accidental de quienes la rodean debido a su maldición de Mala Suerte, Fuuko Izumo decide quitarse la vida hasta que conoce a Andy, un hombre inmortal que anhela desesperadamente encontrar la muerte definitiva. La combinación entre la desdicha de Fuuko y la regeneración imposible de Andy llama la atención de la Unión, una organización que caza a los Negadores para proteger o desafiar las reglas impuestas al mundo. Juntos reescribirán el destino enfrentando misiones imposibles y bucles temporales.",
	80: "Yato es un dios menor sin templo propio que acepta cualquier recado mundano por apenas cinco yenes con el sueño lejano de reunir millones de fieles algún día. Durante una misión conoce a Hiyori Iki, una estudiante de buen corazón cuyo espíritu comienza a desprenderse de su cuerpo tras salvarlo de un accidente de tráfico. Acompañados por el rebelde espíritu arma Yukine, enfrentarán fantasmas nacidos del rencor humano mientras salen a la luz los oscuros secretos del pasado de Yato.",
	81: "En la Academia Kamome corre el rumor de los Siete Misterios escolares, encabezados por Hanako-san, un espíritu del baño de chicas capaz de conceder deseos a cambio de un precio equivalente. Cuando la romántica estudiante Nene Yashiro lo invoca esperando ayuda amorosa, descubre que Hanako es en realidad un chico travieso que vigila el equilibrio entre humanos y seres sobrenaturales. Atada a él por una maldición tras comerse una escama de sirena, Nene y el exorcista Kou se sumergen en enigmas cada vez más oscuros.",
	82: "Rudo sobrevive en los barrios pobres de una ciudad flotante donde los descendientes de criminales son despreciados y donde todo lo considerado basura —incluidas personas— es arrojado al Abismo exterior. Acusado injustamente del asesinato de su padre adoptivo Regto, es lanzado al vacío y despierta en un vertedero tóxico poblado por monstruos hechos de desperdicios. Rescatado por el limpiador Enjin, descubre su poder como Giver para dar vida a objetos preciados y jura regresar a la superficie para cobrarse justicia.",
	83: "Tras descubrir que por sus venas corre la sangre de los legendarios Oni justo cuando un asesino de la organización Momotaro ataca y arrebata la vida a su padre adoptivo, el rebelde Shiki Ichinose despierta un poder demoníaco incontrolable. Rescatado por el enigmático Naito Mudano, ingresa en la Academia Rakshasa, un centro secreto dedicado a entrenar a jóvenes Oni para defender su existencia en una guerra ancestral oculta. Combates brutales, habilidades sanguíneas y la sombra de la venganza marcan su camino.",
	84: "Ambientada años antes de que Izuku Midoriya heredara el One For All, sigue a Koichi Haimawari, un universitario amable cuyo don de deslizamiento apenas le servía para recoger basura y ayudar en pequeños recados nocturnos. Todo cambia al cruzarse con el rudo justiciero Knuckleduster y la idol callejera Pop Step, formando un trío de vigilantes clandestinos sin licencia en las calles de Naruhata. Mientras combaten la peligrosa droga Trigger, aparecen figuras clave de la U.A. en plena juventud.",
	85: "Nueva serialización ambientada dentro del universo de Jujutsu Kaisen creada por Gege Akutami junto al dibujante Yuji Iwasaki, que expande los misterios de la hechicería hacia una etapa inédita llena de maldiciones de grado especial. Una generación renovada de hechiceros y técnicas malditas desconocidas entra en escena cuando antiguas barreras comienzan a resquebrajarse tras el fin de la era previa. Combates tácticos, dominios espectaculares y la tensión característica de la franquicia regresan con un enfoque fresco.",
	86: "Baki Hanma es un joven luchador de apenas diecisiete años sometido desde niño a los entrenamientos más extremos y sangrientos con un único objetivo vital: volverse lo bastante fuerte para derrotar a su propio padre, Yujiro Hanma, temido mundialmente como el Ogro. Para lograrlo desciende a arenas clandestinas bajo el Tokyo Dome y desafía a maestros de kárate, boxeadores, luchadores callejeros y guerreros de todo el planeta. Puro despliegue anatómico, orgullo marcial y duelos al límite sin reglas.",
	87: "Estados Unidos, 1890: una monumental carrera a caballo de costa a costa desde San Diego hasta Nueva York ofrece cincuenta millones de dólares al vencedor, atrayendo a jinetes, pistoleros y aventureros de todo el mundo. El exjockey paralítico Johnny Joestar recupera momentáneamente la sensibilidad en las piernas al rozar las misteriosas esferas de acero giratorias del enigmático Gyro Zeppeli, decidiendo unirse a la travesía. Tras la competencia se oculta una conspiración presidencial en torno a reliquias sagradas.",
	88: "Tras el terremoto de 2011, extrañas formaciones rocosas conocidas como los Ojos de la Muralla surgen en la ciudad de Morioh, y entre sus grietas Yasuho Hirose rescata a un joven desnudo con amnesia total y cuatro testículos al que adopta la familia Higashikata como Josuke. Sin recuerdos ni pasado, descubre que posee el Stand Soft & Wet y que su identidad está ligada a un intercambio equivalente imposible y a misteriosos humanos de roca. Intriga, misterio médico y giros sorprendentes definen esta octava parte.",
	89: "Ambientada en las islas de Hawái en la actualidad, sigue a Jodio Joestar, un joven pragmático de quince años que colabora junto a su hermano Dragona en trabajos turbios para proteger a su familia y alcanzar la cima económica mediante el poder de su Stand November Rain. Cuando su jefa Meryl Mei Qi les encarga robar un valioso diamante de la mansión de un turista japonés, la operación se complica con fuerzas sobrenaturales vinculadas a piedras de lava capaces de atraer la riqueza. Comienza así la novena era JoJo.",
	90: "El ginecólogo Gorou Amamiya ve su tranquila rutina hospitalaria trastocada cuando su idol favorita, Ai Hoshino del grupo B-Komachi, acude en secreto a dar a luz gemelos en su clínica rural. Tras ser asesinado la noche del parto por un acosador fanático, Gorou renace inexplicablemente como Aquamarine, uno de los bebés recién nacidos de Ai, junto a su hermana Ruby, también reencarnada. Años después, marcados por la tragedia en el mundo del espectáculo, se adentran en la industria del entretenimiento buscando la verdad.",
	91: "En el año 2019, treinta y un años después de que una misteriosa explosión destruyera Tokio y desencadenara la Tercera Guerra Mundial, la reconstruida metrópoli Neo-Tokio hierve entre corrupción política, revueltas callejeras y bandas juveniles de motoristas. Durante una persecución nocturna liderada por Shotaro Kaneda, su inseparable amigo Tetsuo Shima sufre un choque con un extraño niño anciano de aspecto experimental. Ese accidente despierta en Tetsuo poderes telequinéticos incontrolables vinculados al legendario proyecto secreto Akira.",
	92: "Tras tres años de entrenamiento intensivo tan absurdo como implacable que le costó todo el cabello, Saitama ha alcanzado una fuerza tan absoluta que derrota de un solo golpe a cualquier monstruo o villano que se cruce en su camino. Aburrido por haber perdido la emoción del combate y trabajando como héroe solo por pasatiempo junto a su fiel discípulo cyborg Genos, se inscribe en la Asociación de Héroes pese a quedar relegado a la Clase C. Sátira brillante, acción desbordante de Murata y personajes memorables.",
	93: "Desde el periodo Edo, las grandes corporaciones japonesas resuelven disputas comerciales millonarias evitando los tribunales mediante combates clandestinos sin reglas conocidos como encuentros Kengan, donde contratan a gladiadores letales. Kazuo Yamashita, un oficinista de cincuenta y seis años gris y endeudado, recibe inesperadamente el encargo de representar a su empresa junto al salvaje y misterioso luchador Ohma Tokita. Ambos se abrirán paso por el brutal Torneo de Aniquilación Kengan entre estilos marciales letales y traiciones empresariales.",
	94: "Cada mil años, todos los dioses del panteón mundial se reúnen en el Valhalla para decidir si la humanidad merece seguir existiendo, y esta vez votan unánimemente por su extinción definitiva. En el último segundo, la valquiria Brunhilde invoca la antigua cláusula del Ragnarok: trece combates uno contra uno entre las deidades más temibles y trece héroes históricos humanos unidos a valquirias convertidas en armas divinas. De Adán y Sasaki Kojiro hasta Nikola Tesla, cada duelo decide el destino del mundo.",
	95: "Maomao, hija de un excéntrico boticario del distrito rojo apasionada por las hierbas medicinales y obsesionada con probar venenos en su propio brazo, es secuestrada y vendida como humilde sirvienta en el palacio interior del imperio. Decidida a pasar desapercibida hasta recuperar su libertad, no logra contener su curiosidad cuando dos bebés reales enferman misteriosamente y resuelve el enigma de inmediato. Su ingenio llama la atención del enigmático eunuco Jinshi, convirtiéndola en catadora y detective de intrigas palaciegas.",
	96: "Diez años después de que misteriosos portales conectaran el mundo humano con mazmorras infestadas de monstruos, Sung Jinwoo sobrevive humillado como el cazador de rango E más débil de toda la humanidad para pagar las facturas médicas de su madre. Tras quedar abandonado al borde de la muerte en una letal mazmorra doble, despierta elegido por un misterioso Sistema visible únicamente para él que le permite subir de nivel sin límites. Con cada misión y sombra invocada pasa de presa vulnerable a monarca imparable.",
	97: "Usagi Tsukino es una estudiante de catorce años llorona, dormilona y de notas desastrosas cuya rutina cambia por completo cuando rescata a Luna, una gata negra parlante con una media luna en la frente. Luna le entrega un broche mágico para transformarse en Sailor Moon, la guerrera del amor y la justicia encargada de detener al Reino Oscuro que roba energía humana y encontrar a la misteriosa Princesa de la Luna junto al Cristal de Plata. Acompañada por las demás Sailor Guardians y Tuxedo Mask, forjará un clásico eterno del shōjo."
};
function normalizeCatalogLookupKey(title: string): string {
	return title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
}
const EXTENDED_SYNOPSIS_BY_TITLE = new Map(MANGA_CATALOG.map((item) => [normalizeCatalogLookupKey(item.title), CATALOG_SYNOPSES_ES[item.id] || ""]));
EXTENDED_SYNOPSIS_BY_TITLE.set("hunter x hunter", CATALOG_SYNOPSES_ES[12]);
EXTENDED_SYNOPSIS_BY_TITLE.set("demon slayer", CATALOG_SYNOPSES_ES[3]);
EXTENDED_SYNOPSIS_BY_TITLE.set("kimetsu no yaiba", CATALOG_SYNOPSES_ES[3]);
EXTENDED_SYNOPSIS_BY_TITLE.set("shingeki no kyojin", CATALOG_SYNOPSES_ES[11]);
EXTENDED_SYNOPSIS_BY_TITLE.set("attack on titan", CATALOG_SYNOPSES_ES[11]);
EXTENDED_SYNOPSIS_BY_TITLE.set("spy x family", CATALOG_SYNOPSES_ES[8]);
EXTENDED_SYNOPSIS_BY_TITLE.set("komi san", CATALOG_SYNOPSES_ES[40]);
EXTENDED_SYNOPSIS_BY_TITLE.set("kaguya sama", CATALOG_SYNOPSES_ES[38]);
EXTENDED_SYNOPSIS_BY_TITLE.set("sono bisque doll", CATALOG_SYNOPSES_ES[41]);
EXTENDED_SYNOPSIS_BY_TITLE.set("haikyu", CATALOG_SYNOPSES_ES[22]);
EXTENDED_SYNOPSIS_BY_TITLE.set("haikyuu", CATALOG_SYNOPSES_ES[22]);
EXTENDED_SYNOPSIS_BY_TITLE.set("record of ragnarok", CATALOG_SYNOPSES_ES[94]);
EXTENDED_SYNOPSIS_BY_TITLE.set("shuumatsu no valkyrie", CATALOG_SYNOPSES_ES[94]);
EXTENDED_SYNOPSIS_BY_TITLE.set("the apothecary diaries", CATALOG_SYNOPSES_ES[95]);
EXTENDED_SYNOPSIS_BY_TITLE.set("los diarios de la boticaria", CATALOG_SYNOPSES_ES[95]);
EXTENDED_SYNOPSIS_BY_TITLE.set("kusuriya no hitorigoto", CATALOG_SYNOPSES_ES[95]);
EXTENDED_SYNOPSIS_BY_TITLE.set("toilet bound hanako kun", CATALOG_SYNOPSES_ES[81]);
EXTENDED_SYNOPSIS_BY_TITLE.set("jibaku shounen hanako kun", CATALOG_SYNOPSES_ES[81]);
EXTENDED_SYNOPSIS_BY_TITLE.set("sailor moon", CATALOG_SYNOPSES_ES[97]);
EXTENDED_SYNOPSIS_BY_TITLE.set("steel ball run", CATALOG_SYNOPSES_ES[87]);
EXTENDED_SYNOPSIS_BY_TITLE.set("jojolion", CATALOG_SYNOPSES_ES[88]);
EXTENDED_SYNOPSIS_BY_TITLE.set("the jojolands", CATALOG_SYNOPSES_ES[89]);
EXTENDED_SYNOPSIS_BY_TITLE.set("los caballeros del zodiaco", CATALOG_SYNOPSES_ES[77]);
EXTENDED_SYNOPSIS_BY_TITLE.set("grappler baki", CATALOG_SYNOPSES_ES[86]);
export function getExtendedCatalogSynopsis(seriesTitle: string): string | null {
	const key = normalizeCatalogLookupKey(seriesTitle);
	if (!key) return null;
	const direct = EXTENDED_SYNOPSIS_BY_TITLE.get(key);
	if (direct) return direct;
	for (const [entryKey, syn] of EXTENDED_SYNOPSIS_BY_TITLE.entries()) if (syn && (entryKey.includes(key) || key.includes(entryKey))) return syn;
	return null;
}
export function findCatalogMangaByTitle(seriesTitle: string): CatalogMangaItem | null {
	const key = normalizeCatalogLookupKey(seriesTitle).replace(/×/g, "x");
	if (!key) return null;
	for (const item of MANGA_CATALOG) {
		if (normalizeCatalogLookupKey(item.title).replace(/×/g, "x") === key) return item;
		const paren = item.title.match(/\(([^)]+)\)/)?.[1];
		if (paren && normalizeCatalogLookupKey(paren).replace(/×/g, "x") === key) return item;
	}
	return null;
}
