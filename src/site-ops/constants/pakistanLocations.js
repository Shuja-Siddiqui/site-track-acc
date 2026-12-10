/** Static Pakistan provinces / territories and major cities for site forms & filters. */

export const PAKISTAN_PROVINCES = [
  "Punjab",
  "Sindh",
  "Khyber Pakhtunkhwa",
  "Balochistan",
  "Islamabad Capital Territory",
  "Gilgit-Baltistan",
  "Azad Jammu and Kashmir",
];

/** Cities grouped by province / territory (common spellings used in forms). */
export const PAKISTAN_CITIES_BY_PROVINCE = {
  Punjab: [
    "Ahmedpur East",
    "Attock",
    "Bahawalnagar",
    "Bahawalpur",
    "Bhakkar",
    "Chakwal",
    "Chiniot",
    "Dera Ghazi Khan",
    "Faisalabad",
    "Gujranwala",
    "Gujrat",
    "Hafizabad",
    "Jhang",
    "Jhelum",
    "Kasur",
    "Khanewal",
    "Khushab",
    "Lahore",
    "Layyah",
    "Lodhran",
    "Mandi Bahauddin",
    "Mianwali",
    "Multan",
    "Muzaffargarh",
    "Nankana Sahib",
    "Narowal",
    "Okara",
    "Pakpattan",
    "Rahim Yar Khan",
    "Rajanpur",
    "Rawalpindi",
    "Sahiwal",
    "Sargodha",
    "Sheikhupura",
    "Sialkot",
    "Toba Tek Singh",
    "Vehari",
    "Wah Cantonment",
  ],
  Sindh: [
    "Badin",
    "Dadu",
    "Ghotki",
    "Hyderabad",
    "Jacobabad",
    "Jamshoro",
    "Karachi",
    "Kashmore",
    "Khairpur",
    "Larkana",
    "Matiari",
    "Mirpur Khas",
    "Naushahro Feroze",
    "Nawabshah",
    "Qambar Shahdadkot",
    "Sanghar",
    "Shahdadpur",
    "Shikarpur",
    "Sukkur",
    "Tando Adam",
    "Tando Allahyar",
    "Tando Muhammad Khan",
    "Thatta",
    "Umerkot",
  ],
  "Khyber Pakhtunkhwa": [
    "Abbottabad",
    "Bannu",
    "Batagram",
    "Charsadda",
    "Chitral",
    "Dera Ismail Khan",
    "Hangu",
    "Haripur",
    "Kohat",
    "Lakki Marwat",
    "Lower Dir",
    "Malakand",
    "Mansehra",
    "Mardan",
    "Nowshera",
    "Peshawar",
    "Shangla",
    "Swabi",
    "Swat",
    "Tank",
    "Upper Dir",
  ],
  Balochistan: [
    "Chaman",
    "Gwadar",
    "Hub",
    "Khuzdar",
    "Lasbela",
    "Loralai",
    "Mastung",
    "Nushki",
    "Panjgur",
    "Pishin",
    "Quetta",
    "Sibi",
    "Turbat",
    "Zhob",
    "Ziarat",
  ],
  "Islamabad Capital Territory": ["Islamabad"],
  "Gilgit-Baltistan": [
    "Gilgit",
    "Skardu",
    "Hunza",
    "Ghanche",
    "Ghizer",
    "Diamer",
    "Astore",
    "Shigar",
    "Kharmang",
    "Nagar",
  ],
  "Azad Jammu and Kashmir": [
    "Muzaffarabad",
    "Mirpur",
    "Kotli",
    "Bhimber",
    "Rawalakot",
    "Bagh",
    "Hattian Bala",
    "Neelum",
    "Sudhanoti",
  ],
};

/** Flat sorted unique city list for dropdowns / filters. */
export const PAKISTAN_CITIES = [
  ...new Set(
    Object.values(PAKISTAN_CITIES_BY_PROVINCE).flatMap((cities) => cities),
  ),
].sort((a, b) => a.localeCompare(b));

const CITY_TO_PROVINCE = Object.entries(PAKISTAN_CITIES_BY_PROVINCE).reduce(
  (acc, [province, cities]) => {
    cities.forEach((city) => {
      acc[String(city).toLowerCase()] = province;
    });
    return acc;
  },
  {},
);

export const getCitiesForProvince = (province) => {
  const key = String(province || "").trim();
  if (!key) return PAKISTAN_CITIES;
  const cities = PAKISTAN_CITIES_BY_PROVINCE[key];
  return Array.isArray(cities) && cities.length ? cities : PAKISTAN_CITIES;
};

export const getProvinceForCity = (city) =>
  CITY_TO_PROVINCE[String(city || "").trim().toLowerCase()] || "";
