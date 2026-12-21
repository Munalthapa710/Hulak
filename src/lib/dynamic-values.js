// Synthetic test data for both request templates and the isolated script runtime.
// Host names, addresses and phone numbers use example ranges.
const integer = (n) => Math.floor(Math.random() * n);
const pick = (items) => () => items[integer(items.length)];
const repeat = (count, generate, separator = "") =>
  Array.from({ length: count }, () => generate()).join(separator);
const alphaNumeric = pick("abcdefghijklmnopqrstuvwxyz0123456789");
const hex = (n) => repeat(n, pick("0123456789abcdef"));
const number = (n) => repeat(n, pick("0123456789"));
const letters = pick("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
const verb = pick([
  "deploy",
  "connect",
  "index",
  "render",
  "publish",
  "filter",
  "send",
]);
const image = (category) => () =>
  "https://images.example.org/" + category + "/" + hex(8) + ".jpg";
// Synthetic test formats only. Never generate a usable payment credential.
const bankCode = () => repeat(4, letters);
const first = pick([
  "Samira",
  "Alex",
  "Amir",
  "Riya",
  "Nora",
  "Ari",
  "Kiran",
  "Maya",
  "Vera",
  "Kai",
  "Daniel",
  "Leila",
]);
const last = pick([
  "Miller",
  "Carter",
  "Lee",
  "Joshi",
  "Shah",
  "Park",
  "Chen",
  "Tan",
  "Silva",
  "Ortiz",
  "Kim",
  "Patel",
]);
const noun = pick([
  "harbor",
  "glade",
  "ocean",
  "maple",
  "cloud",
  "summit",
  "valley",
  "field",
  "forest",
  "road",
  "lake",
  "cedar",
]);
const adjective = pick([
  "quiet",
  "misty",
  "sunny",
  "warm",
  "deep",
  "bright",
  "light",
  "swift",
  "gentle",
  "green",
]);
const word = () => (integer(2) ? adjective() : noun());
const lorem = pick(
  "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt labore magna aliqua enim veniam".split(
    " ",
  ),
);
const sentence = () => {
  const s = repeat(5 + integer(7), lorem, " ");
  return s[0].toUpperCase() + s.slice(1) + ".";
};
const paragraph = () => repeat(3 + integer(3), sentence, " ");
const login = () => first() + "." + last() + number(4);
const exampleDomain = pick(["example.org", "example.net", "example.com"]);
const domain = () => noun() + number(2) + "." + exampleDomain();
const protocol = pick(["https", "http"]);
const phone = () =>
  pick(["202", "212", "415", "617", "718"])() + "-555-01" + number(2);
const city = pick([
  "Kathmandu",
  "Pokhara",
  "Toronto",
  "London",
  "Paris",
  "Tokyo",
  "Lisbon",
  "Melbourne",
  "Dublin",
]);
const country = pick([
  "Nepal",
  "Canada",
  "Japan",
  "Portugal",
  "Ireland",
  "Australia",
  "France",
  "India",
]);
const ext = pick([
  "txt",
  "csv",
  "xml",
  "json",
  "pdf",
  "jpeg",
  "png",
  "mp3",
  "mp4",
]);
const fileType = pick(["application", "audio", "image", "text", "video"]);
const fileName = () => noun() + "-" + number(4) + "." + ext();
const directory = () => "/" + noun() + "/" + noun();
const date = (days) =>
  new Date(
    Date.now() + Math.sign(days) * (1000 + integer(Math.abs(days) * 86400000)),
  ).toString();
const coords = (max) => (Math.random() * max * 2 - max).toFixed(4);
const product = pick([
  "Chair",
  "Bottle",
  "Backpack",
  "Keyboard",
  "Shirt",
  "Table",
  "Hat",
  "Notebook",
]);
const material = pick([
  "Cotton",
  "Steel",
  "Wooden",
  "Leather",
  "Plastic",
  "Rubber",
]);
const productStyle = pick([
  "Classic",
  "Modern",
  "Small",
  "Large",
  "Rustic",
  "Handmade",
  "Ergonomic",
]);
const department = pick([
  "Sports",
  "Outdoors",
  "Grocery",
  "Home",
  "Garden",
  "Books",
  "Computers",
  "Music",
]);

export const dynamic = {
  $guid: () => crypto.randomUUID(),
  $randomUUID: () => crypto.randomUUID(),
  $timestamp: () => String(Math.floor(Date.now() / 1000)),
  $isoTimestamp: () => new Date().toISOString(),
  $randomInt: () => String(integer(1001)),
  $randomAlphaNumeric: alphaNumeric,
  $randomBoolean: pick(["true", "false"]),
  $randomPassword: () =>
    repeat(
      15,
      pick("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"),
    ),
  $randomUserAgent: pick([
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  ]),
  $randomAvatarImage: image("avatar"),
  $randomImageUrl: image("photos"),
  $randomAbstractImage: image("abstract"),
  $randomAnimalsImage: image("animals"),
  $randomBusinessImage: image("business"),
  $randomCatsImage: image("cats"),
  $randomCityImage: image("city"),
  $randomFoodImage: image("food"),
  $randomNightlifeImage: image("nightlife"),
  $randomFashionImage: image("fashion"),
  $randomPeopleImage: image("people"),
  $randomNatureImage: image("nature"),
  $randomSportsImage: image("sports"),
  $randomTransportImage: image("transport"),
  $randomImageDataUri: () =>
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">' +
        '<rect width="128" height="128" fill="#' +
        hex(6) +
        '"/>' +
        '<circle cx="64" cy="64" r="44" fill="#' +
        hex(6) +
        '"/></svg>',
    ),
  $randomBankAccount: () => number(8),
  $randomBankAccountName: pick([
    "Savings Account",
    "Checking Account",
    "Loan Account",
    "Deposit Account",
  ]),
  $randomCreditCardMask: () => number(4),
  $randomBankAccountBic: () => bankCode() + "ZZ" + letters() + "1",
  $randomBankAccountIban: () => "GB00" + bankCode() + number(14),
  $randomTransactionType: pick([
    "payment",
    "withdrawal",
    "invoice",
    "deposit",
    "transfer",
  ]),
  $randomBitcoin: () =>
    pick("13")() +
    repeat(
      33,
      pick("123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"),
    ),
  $randomBs: () =>
    [
      dynamic.$randomBsBuzz(),
      dynamic.$randomBsAdjective(),
      dynamic.$randomBsNoun(),
    ].join(" "),
  $randomBsAdjective: pick([
    "scalable",
    "open",
    "distributed",
    "integrated",
    "global",
  ]),
  $randomBsBuzz: pick(["leverage", "scale", "deliver", "streamline", "build"]),
  $randomBsNoun: pick([
    "platforms",
    "markets",
    "networks",
    "services",
    "systems",
  ]),
  $randomCatchPhrase: () =>
    [
      dynamic.$randomCatchPhraseAdjective(),
      dynamic.$randomCatchPhraseDescriptor(),
      dynamic.$randomCatchPhraseNoun(),
    ].join(" "),
  $randomCatchPhraseAdjective: pick([
    "Adaptive",
    "Flexible",
    "Connected",
    "Intuitive",
  ]),
  $randomCatchPhraseDescriptor: pick([
    "real-time",
    "mobile",
    "digital",
    "interactive",
  ]),
  $randomCatchPhraseNoun: pick([
    "collaboration",
    "analysis",
    "support",
    "architecture",
  ]),
  $randomDatabaseColumn: pick([
    "name",
    "id",
    "createdAt",
    "updatedAt",
    "userId",
    "email",
  ]),
  $randomDatabaseType: pick([
    "varchar",
    "integer",
    "decimal",
    "text",
    "timestamp",
  ]),
  $randomDatabaseCollation: pick([
    "utf8_bin",
    "utf8mb4_general_ci",
    "latin1_swedish_ci",
  ]),
  $randomDatabaseEngine: pick(["MyISAM", "InnoDB", "MEMORY", "ARCHIVE"]),
  $randomVerb: verb,
  $randomIngverb: pick([
    "deploying",
    "connecting",
    "indexing",
    "rendering",
    "publishing",
    "filtering",
    "sending",
  ]),
  $randomPhrase: () =>
    "We can " + verb() + " the " + adjective() + " " + noun() + ".",
  $randomColor: pick([
    "red",
    "blue",
    "green",
    "orange",
    "black",
    "white",
    "purple",
    "pink",
    "teal",
  ]),
  $randomHexColor: () => "#" + hex(6),
  $randomAbbreviation: () => repeat(3, pick("ABCDEFGHIJKLMNOPQRSTUVWXYZ")),
  $randomIP: () =>
    pick(["192.0.2.", "198.51.100.", "203.0.113."])() + (1 + integer(254)),
  $randomIPV6: () => "2001:0db8:" + repeat(6, () => hex(4), ":"),
  $randomMACAddress: () => "02:" + repeat(5, () => hex(2), ":"),
  $randomLocale: pick([
    "en_US",
    "en_GB",
    "en_CA",
    "fr_FR",
    "ja_JP",
    "pt_BR",
    "de_DE",
  ]),
  $randomProtocol: protocol,
  $randomSemver: () => repeat(3, () => integer(10), "."),
  $randomFirstName: first,
  $randomLastName: last,
  $randomFullName: () => first() + " " + last(),
  $randomNamePrefix: pick(["Dr.", "Ms.", "Mr.", "Mx.", "Prof."]),
  $randomNameSuffix: pick(["Jr.", "Sr.", "II", "III", "PhD"]),
  $randomJobArea: pick([
    "Quality",
    "Integration",
    "Operations",
    "Marketing",
    "Research",
    "Data",
  ]),
  $randomJobType: pick([
    "Engineer",
    "Analyst",
    "Manager",
    "Designer",
    "Developer",
    "Coordinator",
  ]),
  $randomJobDescriptor: pick([
    "Senior",
    "Lead",
    "Regional",
    "Principal",
    "Junior",
    "International",
  ]),
  $randomJobTitle: () =>
    [
      dynamic.$randomJobDescriptor(),
      dynamic.$randomJobArea(),
      dynamic.$randomJobType(),
    ].join(" "),
  $randomPhoneNumber: phone,
  $randomPhoneNumberExt: () => phone() + " x" + number(4),
  $randomCity: city,
  $randomStreetName: () =>
    last() + " " + pick(["Street", "Lane", "Road", "Avenue", "Drive"])(),
  $randomStreetAddress: () => number(4) + " " + dynamic.$randomStreetName(),
  $randomCountry: country,
  $randomCountryCode: pick(["NP", "CA", "JP", "PT", "IE", "AU", "FR", "IN"]),
  $randomLatitude: () => coords(90),
  $randomLongitude: () => coords(180),
  $randomCurrencyCode: pick(["NPR", "USD", "EUR", "GBP", "JPY", "INR", "CAD"]),
  $randomCurrencyName: pick([
    "Nepalese Rupee",
    "US Dollar",
    "Euro",
    "Japanese Yen",
    "Indian Rupee",
    "Canadian Dollar",
  ]),
  $randomCurrencySymbol: pick(["₨", "$", "€", "£", "¥", "₹"]),
  $randomCompanySuffix: pick(["Inc", "Group", "Ltd", "LLC"]),
  $randomCompanyName: () => last() + " " + dynamic.$randomCompanySuffix(),
  $randomDateFuture: () => date(365),
  $randomDatePast: () => date(-365),
  $randomDateRecent: () => date(-1),
  $randomWeekday: pick([
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ]),
  $randomMonth: pick(
    "January February March April May June July August September October November December".split(
      " ",
    ),
  ),
  $randomDomainName: domain,
  $randomDomainWord: noun,
  $randomDomainSuffix: pick(["org", "com", "net"]),
  $randomEmail: () => login() + "@" + domain(),
  $randomExampleEmail: () => login() + "@" + exampleDomain(),
  $randomUserName: login,
  $randomUrl: () => protocol() + "://" + domain(),
  $randomFileName: fileName,
  $randomFileType: fileType,
  $randomFileExt: ext,
  $randomCommonFileName: fileName,
  $randomCommonFileType: fileType,
  $randomCommonFileExt: ext,
  $randomFilePath: () => directory() + "/" + fileName(),
  $randomDirectoryPath: directory,
  $randomMimeType: pick([
    "application/json",
    "image/png",
    "image/jpeg",
    "text/csv",
    "text/plain",
    "audio/mpeg",
    "video/mp4",
  ]),
  $randomPrice: () => (integer(100001) / 100).toFixed(2),
  $randomProduct: product,
  $randomProductAdjective: productStyle,
  $randomProductMaterial: material,
  $randomProductName: () => [productStyle(), material(), product()].join(" "),
  $randomDepartment: department,
  $randomNoun: noun,
  $randomAdjective: adjective,
  $randomWord: word,
  $randomWords: () => repeat(3, word, " "),
  $randomLoremWord: lorem,
  $randomLoremWords: () => repeat(3, lorem, " "),
  $randomLoremSentence: sentence,
  $randomLoremSentences: () => repeat(3, sentence, " "),
  $randomLoremParagraph: paragraph,
  $randomLoremParagraphs: () => repeat(3, paragraph, "\n\n"),
  $randomLoremText: () => (integer(2) ? sentence() : paragraph()),
  $randomLoremSlug: () => repeat(3, lorem, "-"),
  $randomLoremLines: () => repeat(3, sentence, "\n"),
};
