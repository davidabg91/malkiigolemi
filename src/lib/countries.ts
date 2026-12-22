import { nameKey } from "./suggest";

/**
 * Countries of origin. A product keeps the two-letter code of a country from this list („IT“), so one country
 * is always one filter in the shop, however it was typed. Anything else the admin writes is kept as text.
 * Each line: code, the name as shown, other names it is also found by.
 */
const LIST = `
AF|Афганистан
AL|Албания
DZ|Алжир
AD|Андора
AO|Ангола
AR|Аржентина
AM|Армения
AU|Австралия
AT|Австрия
AZ|Азербайджан
BS|Бахамски острови|Бахами
BH|Бахрейн
BD|Бангладеш
BB|Барбадос
BY|Беларус|Белорусия
BE|Белгия
BZ|Белиз
BJ|Бенин
BT|Бутан
BO|Боливия
BA|Босна и Херцеговина
BW|Ботсвана
BR|Бразилия
BN|Бруней
BG|България
BF|Буркина Фасо
BI|Бурунди
KH|Камбоджа
CM|Камерун
CA|Канада
CV|Кабо Верде
CF|Централноафриканска република
TD|Чад
CL|Чили
CN|Китай|China,КНР,ПРС,PRC
CO|Колумбия
CG|Конго
CR|Коста Рика
CI|Кот д’Ивоар|Бряг на слоновата кост
HR|Хърватия|Хърватска,Croatia
CU|Куба
CY|Кипър|Cyprus
CZ|Чехия|Чешка република,Czechia
DK|Дания|Denmark
DM|Доминика
DO|Доминиканска република
EC|Еквадор
EG|Египет|Egypt
SV|Салвадор
EE|Естония
ET|Етиопия
EU|Европейски съюз|ЕС,Европа
FI|Финландия
FR|Франция|France
GA|Габон
GM|Гамбия
GE|Грузия|Georgia
DE|Германия|Germany,Deutschland
GH|Гана
GR|Гърция|Greece
GT|Гватемала
GN|Гвинея
GY|Гаяна
HT|Хаити
HN|Хондурас
HK|Хонконг|Hong Kong
HU|Унгария|Hungary
IS|Исландия
IN|Индия
ID|Индонезия
IR|Иран
IQ|Ирак
IE|Ирландия|Ireland
IL|Израел
IT|Италия|Italy
JM|Ямайка
JP|Япония|Japan
JO|Йордания
KZ|Казахстан
KE|Кения
XK|Косово
KW|Кувейт
KG|Киргизстан
LA|Лаос
LV|Латвия
LB|Ливан
LR|Либерия
LY|Либия
LI|Лихтенщайн
LT|Литва|Lithuania
LU|Люксембург
MG|Мадагаскар
MW|Малави
MY|Малайзия
MV|Малдиви
ML|Мали
MT|Малта
MR|Мавритания
MU|Мавриций
MX|Мексико
MD|Молдова|Молдавия
MC|Монако
MN|Монголия
ME|Черна гора|Montenegro
MA|Мароко|Morocco
MZ|Мозамбик
MM|Мианмар|Бирма
NA|Намибия
NP|Непал
NL|Нидерландия|Холандия,Нидерландия (Холандия),Netherlands,Holland
NZ|Нова Зеландия
NI|Никарагуа
NE|Нигер
NG|Нигерия
KP|Северна Корея
MK|Северна Македония|Македония
NO|Норвегия|Norway
OM|Оман
PK|Пакистан
PS|Палестина
PA|Панама
PG|Папуа-Нова Гвинея
PY|Парагвай
PE|Перу
PH|Филипини
PL|Полша|Poland
PT|Португалия
PR|Пуерто Рико
QA|Катар
RO|Румъния|Romania
RU|Русия|Руска федерация,Russia
RW|Руанда
SM|Сан Марино
SA|Саудитска Арабия
SN|Сенегал
RS|Сърбия|Serbia
SC|Сейшели
SL|Сиера Леоне
SG|Сингапур
SK|Словакия
SI|Словения
SO|Сомалия
ZA|Южна Африка|ЮАР,Южноафриканска република
KR|Южна Корея|Корея,Korea
ES|Испания|Spain
LK|Шри Ланка|Цейлон
SD|Судан
SR|Суринам
SE|Швеция|Sweden
CH|Швейцария|Switzerland
SY|Сирия
TW|Тайван
TJ|Таджикистан
TZ|Танзания
TH|Тайланд|Тайландия,Thailand
TG|Того
TT|Тринидад и Тобаго
TN|Тунис
TR|Турция|Turkey,Türkiye
TM|Туркменистан
UG|Уганда
UA|Украйна
AE|Обединени арабски емирства|ОАЕ,Емирства,Дубай,UAE
GB|Великобритания|Англия,Обединено кралство,Шотландия,England,UK,United Kingdom
US|САЩ|Съединени щати,Америка,USA,United States
UY|Уругвай
UZ|Узбекистан
VA|Ватикан
VE|Венецуела
VN|Виетнам|Vietnam
YE|Йемен
ZM|Замбия
ZW|Зимбабве
`;

export type Country = { code: string; name: string; also: string[] };

export const COUNTRIES: Country[] = LIST.trim()
  .split("\n")
  .map((line) => {
    const [code, name, also] = line.trim().split("|");
    return { code, name, also: also ? also.split(",") : [] };
  })
  .sort((a, b) => a.name.localeCompare(b.name, "bg"));

const NAMES = new Map(COUNTRIES.map((c) => [c.code, c.name]));

/** What a stored origin reads like: „Италия“ for "IT"; text the admin wrote stays as it is. */
export const originLabel = (origin: string) => NAMES.get(origin) ?? origin;

/**
 * The picture of a country's flag: every country in the list has one in public/flags (from country-flag-icons, MIT).
 * Null for text the admin wrote. A country added to the list needs its picture there too.
 */
export const originFlag = (origin: string) => (NAMES.has(origin) ? `/flags/${origin.toLowerCase()}.svg` : null);

export const MAX_ORIGIN_LENGTH = 60;

/**
 * What to store for an origin as typed: the code when it names a country from the list in any of its names
 * („англия“, „Italy“, "IT"), otherwise the text itself, tidied. "" when nothing was typed.
 */
export function toOrigin(typed: string) {
  // A comma separates the values of the shop's filter in the address.
  const text = typed.replace(/[\s,]+/g, " ").trim();
  if (!text) return "";
  if (NAMES.has(text.toUpperCase())) return text.toUpperCase();
  const key = nameKey(text);
  const country = COUNTRIES.find((c) => [c.name, ...c.also].some((n) => nameKey(n) === key));
  return country?.code ?? text.charAt(0).toLocaleUpperCase("bg") + text.slice(1);
}
