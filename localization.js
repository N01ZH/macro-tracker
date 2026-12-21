"use strict";

(function exposeLocalization(root) {
  const swedish = {
    "A new day starts at midnight. Earlier foods are in ChatGPT under Last 7 days.": "En ny dag börjar vid midnatt. Tidigare livsmedel finns under ChatGPT och Senaste 7 dagarna.",
    "Automatic goals": "Automatiska mål",
    "Change weights": "Ändra vikter",
    "Start": "Start",
    "Unnamed food": "Namnlöst livsmedel",
    "No foods with a known positive amount.": "Inga livsmedel med en känd mängd över noll.",
    "Vitamin B5": "Vitamin B5",
    "Vitamin B7 (Biotin)": "Vitamin B7 (Biotin)",
    "Daily protein goal reached": "Dagens proteinmål uppnått",
    "Daily protein goal not yet reached": "Dagens proteinmål är inte uppnått ännu",
    "Log your weight in Goals. The dashed line marks your target, not a prediction.": "Logga din vikt under Mål. Den streckade linjen visar din målvikt, inte en prognos.",
    "Current weight (kg)": "Nuvarande vikt (kg)",
    "Target weight (kg)": "Målvikt (kg)",
    "Current weight": "Nuvarande vikt",
    "Target weight": "Målvikt",
    "How often do you train?": "Hur ofta tränar du?",
    "Less than once a week": "Mer sällan än en gång i veckan",
    "1–2 times a week": "1–2 gånger i veckan",
    "3–4 times a week": "3–4 gånger i veckan",
    "5 or more times a week": "5 gånger i veckan eller mer",
    "For adults only. Your target weight determines whether the estimate adds or subtracts 250 kcal. Use the same weight in both fields to maintain. Protein ranges from 1.2 to 2.0 g/kg of current weight based on training type. These are editable starting estimates, not medical advice.": "Endast för vuxna. Målvikten avgör om uppskattningen ökar eller minskar med 250 kcal. Ange samma vikt i båda fälten för att behålla vikten. Proteinmålet är 1,2–2,0 g/kg av nuvarande vikt beroende på träningstyp. Det här är justerbara startvärden, inte medicinska råd.",
    "Log weight": "Logga vikt",
    "Weight logged.": "Vikten har loggats.",
    "Enter a weight between 30 and 350 kg.": "Ange en vikt mellan 30 och 350 kg.",
    "Enter a target weight between 30 and 350 kg.": "Ange en målvikt mellan 30 och 350 kg.",
    "One weigh-in per day. Saving recalculates your estimated goals from the new weight and replaces manual targets.": "En vägning per dag. När du sparar räknas dina uppskattade mål om utifrån den nya vikten och ersätter manuella mål.",
    "Weight goals": "Viktmål och utveckling",
    "Log your weight in Goals. The dashed line is your target weight, not a prediction.": "Logga din vikt under Mål. Den streckade linjen visar målvikten, inte en prognos.",
    "Weight history": "Vikthistorik",
    "Weight history chart": "Diagram över viktutveckling",
    "View weigh-ins": "Visa vägningar",
    "Log your first weigh-in to start the chart.": "Logga din första vägning för att börja fylla i diagrammet.",
    "Change since first weigh-in": "Förändring sedan första vägningen",
    "Change needed to reach target": "Viktförändring kvar till målet",
    "Calorie comparison uses your current daily goal and the last 30 completed days with food logged. Today and unlogged days are excluded.": "Kalorierna jämförs med ditt nuvarande dagsmål för de senaste 30 avslutade dagarna. Bara dagar med matlogg räknas, och idag visas inte.",
    "Days with food logged": "Dagar med matlogg",
    "Days over calorie goal": "Dagar över kalorimålet",
    "Average daily difference from goal": "Genomsnittlig avvikelse från kalorimålet per dag",
    "This is a selection of Swedish menu items. Sides and drinks are separate unless the item says otherwise. Check the restaurant for current nutrition and allergens.": "Det här är ett urval från svenska menyer. Tillbehör och dryck loggas separat om inget annat anges. Kontrollera aktuella näringsvärden och allergener hos restaurangen.",
    "Restaurant product information": "Restaurangens produktinformation",
    "Enter menu item manually": "Lägg in rätt manuellt",
    "Choose a menu item or enter it manually.": "Välj en rätt eller lägg in den manuellt.",
    "No matching menu items. Try another name or enter it manually.": "Inga rätter matchade. Prova ett annat namn eller lägg in rätten manuellt.",
    "The restaurant menu could not load. Use a custom product instead.": "Restaurangmenyn kunde inte laddas. Lägg till en egen produkt i stället.",
    "Nutrition must be entered manually": "Näringsvärden anges manuellt",
    "Enter nutrition per portion from the restaurant before adding.": "Ange restaurangens näringsvärden per portion innan du lägger till rätten.",
    "Check the number of portions before adding.": "Kontrollera antalet portioner innan du lägger till rätten.",
    "Amount (portions)": "Antal portioner",
    "Enter nutrition values for one portion. We'll adjust them to the amount you ate.": "Ange näringsvärden för en portion. Vi räknar om dem till mängden du åt.",
    "per portion": "per portion",
    "portions": "portioner",
    "This includes your saved date of birth, age, sex, height, current and target weight, training frequency and type, allergies and nutrition goals. Weight history, account details and login credentials are excluded. Food summaries include names, amounts, nutrition and available ingredients; lifetime food statistics contain totals only.": "Sammanfattningen innehåller dina sparade uppgifter om födelsedatum, ålder, kön, längd, nuvarande vikt, målvikt, träningsfrekvens, träningstyp, allergier och näringsmål. Vikthistorik, kontouppgifter och inloggningsuppgifter ingår inte. Matöversikter innehåller namn, mängd, näring och tillgängliga ingredienser. Statistik för hela perioden visar bara totalsummor.",
    "MacroTracker — Daily nutrition": "MacroTracker — Daglig näring",
    "YOUR DAILY CHECK-IN": "DIN DAGLIGA ÖVERSIKT",
    "YOUR DAY": "DIN DAG",
    "Today's nutrition": "Dagens näring",
    "See your calories and macros alongside your daily goals, and add foods to your log.": "Följ kalorier och makronäringsämnen mot dina dagliga mål och lägg till mat i din logg.",
    "Today": "Idag",
    "Analytics": "Analys",
    "Goals": "Mål",
    "ChatGPT": "ChatGPT",
    "CALORIES": "KALORIER",
    "Daily energy": "Dagens energi",
    "kcal eaten": "kcal intagna",
    "DAILY GOAL": "DAGLIGT MÅL",
    "kcal left for today": "kcal kvar idag",
    "MACROS": "MAKRONÄRINGSÄMNEN",
    "Your daily balance": "Din dagliga balans",
    "Protein": "Protein",
    "Carbs": "Kolhydrater",
    "Fat": "Fett",
    "g goal": "g mål",
    "Yellow estimates lower-quality protein": "Gult visar uppskattat protein med lägre kvalitet",
    "YOUR TARGETS": "DINA MÅL",
    "Nutrition goals": "Näringsmål",
    "Personalize your estimates or set daily targets yourself, and manage your allergies.": "Anpassa dina uppskattade mål eller ange dagliga mål själv och hantera dina allergier.",
    "Personalize your goals": "Anpassa dina mål",
    "Set up an estimate once. Your age is calculated from your birthdate; you can change your details later.": "Fyll i uppgifterna för att beräkna mål. Åldern räknas ut från födelsedatumet. Du kan ändra uppgifterna senare.",
    "Change profile details": "Ändra profiluppgifter",
    "Date of birth": "Födelsedatum",
    "Age": "Ålder",
    "age": "ålder",
    "unknown": "okänd",
    "not set": "inte angivet",
    "add a birthdate to update automatically": "lägg till födelsedatum för automatisk uppdatering",
    "Sex": "Kön",
    "Height": "Längd",
    "Training": "Träning",
    "Sex used for estimate": "Kön för beräkningen",
    "Use midpoint estimate": "Använd ett genomsnitt",
    "Female": "Kvinna",
    "Male": "Man",
    "Height (cm)": "Längd (cm)",
    "Weight (kg)": "Vikt (kg)",
    "Everyday activity level": "Din vardagliga aktivitetsnivå",
    "Mostly sitting": "Mestadels stillasittande",
    "Light activity": "Lätt aktivitet",
    "Moderately active": "Måttligt aktiv",
    "Very active": "Mycket aktiv",
    "Training type": "Typ av träning",
    "No structured training": "Ingen regelbunden träning",
    "Endurance training": "Uthållighetsträning",
    "Gym / weight lifting": "Gym / styrketräning",
    "Sports / team training": "Sport / lagträning",
    "Goal": "Viktmål",
    "Maintain weight": "Behålla vikten",
    "Lose weight": "Gå ner i vikt",
    "Gain weight": "Gå upp i vikt",
    "General estimates only, not medical advice. For adults; if you're under 18, skip this and set goals manually. Training type changes the protein estimate.": "Detta är generella uppskattningar, inte medicinska råd. Beräkningen gäller vuxna. Om du är under 18, hoppa över den och ange mål manuellt. Träningstypen påverkar proteinmålet.",
    "General estimates only, not medical advice. For adults; if you're under 18, skip this and set goals manually. Calories use age, height, weight, sex and activity, then adjust by 250 kcal for weight change. Protein uses 1.2–1.6 g/kg based on training; fat is about 30% of calories and carbs fill the remainder. These are starting points you can edit.": "Generella uppskattningar, inte medicinska råd. Gäller vuxna; om du är under 18, hoppa över beräkningen och ange mål manuellt. Kalorimålet utgår från ålder, längd, vikt, kön och aktivitet, med en justering på 250 kcal för viktförändring. Protein beräknas som 1,2–1,6 g/kg beroende på träning; fett står för cirka 30 % av kalorierna och kolhydrater fyller resterande energi. Det här är startvärden som du kan ändra.",
    "Sex selection is used only for the calorie estimate; the midpoint option uses an average value. It does not change the app's appearance.": "Könsvalet används bara i kaloriuppskattningen. Alternativet genomsnitt använder ett medelvärde. Valet påverkar inte appens utseende.",
    "Manual daily targets are independent; rounded macro targets may not add up exactly to the calorie goal.": "Manuella dagsmål är fristående. Avrundade makromål summerar inte alltid exakt till kalorimålet.",
    "Calculate my goals": "Beräkna mina mål",
    "Skip for now": "Hoppa över tills vidare",
    "Cancel": "Avbryt",
    "Weight:": "Vikt:",
    "Change weight": "Ändra vikt",
    "Saving recalculates estimated goals and replaces manual targets.": "När du sparar räknas de uppskattade målen om och ersätter manuella mål.",
    "Save weight": "Spara vikt",
    "Daily goals": "Dagliga mål",
    "Calories": "Kalorier",
    "Carbohydrates": "Kolhydratintag",
    "Calories (kcal)": "Kalorier (kcal)",
    "Protein (g)": "Protein (g)",
    "& Progress!": "& framsteg!",
    "& Petals!": "& blommor!",
    "for you!": "för dig!",
    "Carbs (g)": "Kolhydrater (g)",
    "Fat (g)": "Fett (g)",
    "Change daily goals": "Ändra dagliga mål",
    "Save daily goals": "Spara dagliga mål",
    "Allergies": "Allergier",
    "Change allergies": "Ändra allergier",
    "Select allergies": "Välj allergier",
    "Select common allergens to get scan warnings, including possible traces. Saved on this device and synced to your account when signed in.": "Välj vanliga allergener för att få varningar vid skanning, även om spår av allergener kan förekomma. Sparas på enheten och synkas till ditt konto när du är inloggad.",
    "Save allergies": "Spara allergier",
    "Nutrition analytics": "Näringsanalys",
    "Ultra macro": "Ultra Macro",
    "YOUR PROGRESS": "DINA FRAMSTEG",
    "Week: last 7 days including today; Month: last 30 days; Lifetime: monthly averages. Today's chart line and average comparisons use your expected progress by now.": "Vecka: de senaste 7 dagarna inklusive idag. Månad: de senaste 30 dagarna. Hela perioden: månadsgenomsnitt. Dagens diagramlinje och jämförelser visar förväntade framsteg hittills idag.",
    "Week": "Vecka",
    "Month": "Månad",
    "Lifetime": "Hela perioden",
    "Show": "Visa",
    "All nutrients": "Alla näringsämnen",
    "Show nutrient": "Visa näringsämne",
    "Daily nutrition": "Dagligt intag",
    "Goal (today: by now)": "Mål (idag: hittills)",
    "YOUR NUTRIENTS": "DINA NÄRINGSÄMNEN",
    "Explore today's vitamins, minerals, and other nutrients using saved food details.": "Se dagens vitaminer, mineraler och andra näringsämnen utifrån sparade livsmedelsuppgifter.",
    "Information may be incomplete. Custom products and foods without barcodes may not have details.": "Informationen kan vara ofullständig. Egna produkter och livsmedel utan streckkod kanske saknar uppgifter.",
    "YOUR NUTRITION SUMMARY": "DIN NÄRINGSSAMMANFATTNING",
    "Review before sharing": "Granska innan du delar",
    "Choose a period and review your summary before sharing it with ChatGPT.": "Välj en period och granska sammanfattningen innan du delar den med ChatGPT.",
    "This includes your saved date of birth, age, sex, height, weight, activity, training, weight goal, allergies and nutrition goals. Food summaries include names, amounts, nutrition and available ingredients; lifetime statistics contain totals only. Account details and login credentials are excluded.": "Sammanfattningen kan innehålla ditt sparade födelsedatum, ålder, kön, längd, vikt, aktivitet, träning, viktmål, allergier och näringsmål. Matsammanfattningar innehåller namn, mängder, näring och tillgängliga ingredienser. Statistik för hela perioden visar bara totalsummor. Kontouppgifter och inloggningsuppgifter tas inte med.",
    "This can contain sensitive health information. Review or edit it below. The button copies your text and opens ChatGPT; nothing is sent automatically. Paste and send it there only if you choose to share it with OpenAI. If copying fails, return here and copy the text manually.": "Sammanfattningen kan innehålla känsliga hälsouppgifter. Granska eller ändra den nedan. Knappen kopierar texten och öppnar ChatGPT; inget skickas automatiskt. Klistra in och skicka där bara om du själv vill dela informationen med OpenAI. Om kopieringen misslyckas kan du kopiera texten manuellt här.",
    "Last 7 days": "Senaste 7 dagarna",
    "Today Ultra macros": "Dagens Ultra Macro",
    "Choose dates": "Välj datum",
    "Lifetime Macro totals": "Makrototaler för hela perioden",
    "From": "Från",
    "To": "Till",
    "Date ranges include both dates and omit foods without a valid date. Changing the selection or today's Ultra food log replaces your preview edits.": "Datumintervall inkluderar både start- och slutdatum. Livsmedel utan giltigt datum utelämnas. Om du ändrar urvalet eller dagens Ultra Macro-logg ersätts dina ändringar i förhandsvisningen.",
    "Summary to copy": "Sammanfattning att kopiera",
    "Copy & open ChatGPT": "Kopiera och öppna ChatGPT",
    "YOUR FOOD": "DIN MAT",
    "Today's log": "Dagens logg",
    "Scan barcode": "Skanna streckkod",
    "Add food": "Lägg till mat",
    "Guest food logs stay on this device; signed-in logs sync to your private account.": "Gästloggar sparas på den här enheten. När du är inloggad synkas loggen till ditt privata konto.",
    "For support email at": "Support:",
    "MADE FOR YOUR EVERYDAY": "GJORD FÖR DIN VARDAG",
    "ALLERGY WARNING": "ALLERGIVARNING",
    "Allergy warning": "Allergivarning",
    "Allergen alert": "Allergenvarning",
    "Milk": "Mjölk",
    "Eggs": "Ägg",
    "Peanuts": "Jordnötter",
    "Tree nuts": "Nötter",
    "Soy": "Soja",
    "Gluten / wheat": "Gluten / vete",
    "Fish": "Fisk",
    "Shellfish": "Skaldjur",
    "Sesame": "Sesam",
    "Celery": "Selleri",
    "Mustard": "Senap",
    "Lupin": "Lupin",
    "Sulfites": "Sulfiter",
    "A food matching your selected allergies was added to your log. Check the package before eating. If you have symptoms of a severe allergic reaction, call emergency services immediately.": "Ett livsmedel som matchar dina valda allergier lades till i loggen. Kontrollera förpackningen innan du äter. Vid tecken på en allvarlig allergisk reaktion, ring 112 omedelbart.",
    "A little awareness goes a long way. Here's how today is looking.": "Lite koll kan göra stor skillnad. Så här ser dagen ut hittills.",
    "Close": "Stäng",
    "FOOD DIARY": "MATDAGBOK",
    "Add a food": "Lägg till ett livsmedel",
    "Find product by name": "Sök produkt efter namn",
    "Choose custom product": "Lägg till egen produkt",
    "Fast food": "Snabbmat",
    "Food name": "Livsmedlets namn",
    "Search products": "Sök produkter",
    "Search menu": "Sök meny",
    "Edit food": "Redigera livsmedel",
    "Save changes": "Spara ändringar",
    "Search sends the food name to Open Food Facts or, if unavailable, USDA. Results are limited to products listed for Sweden. Check the label.": "Sökningen skickar matnamnet till Open Food Facts eller, om tjänsten inte är tillgänglig, USDA. Resultaten begränsas till produkter registrerade i Sverige. Kontrollera förpackningen.",
    "Search sends the food name to Open Food Facts or, if unavailable, USDA. Results are limited to products listed for Sweden. Fast-food coverage is incomplete and is not an official restaurant menu; check the current label.": "Sökningen skickar matnamnet till Open Food Facts eller, om tjänsten inte är tillgänglig, USDA. Resultaten begränsas till produkter registrerade i Sverige. Snabbmatsutbudet kan vara ofullständigt och kommer inte från restaurangernas officiella menyer; kontrollera aktuell information.",
    "Amount (g)": "Mängd (g)",
    "Amount (ml)": "Mängd (ml)",
    "Restaurant": "Restaurang",
    "Choose a restaurant": "Välj restaurang",
    "Brand (optional)": "Märke (valfritt)",
    "Ingredients (optional)": "Ingredienser (valfritt)",
    "Protein quality estimate": "Uppskattning av proteinkvalitet",
    "Estimate from product details": "Uppskatta från produktuppgifter",
    "Complete/high-quality source": "Fullvärdig proteinkälla",
    "Lower-quality or added amino acids": "Lägre kvalitet eller tillsatta aminosyror",
    "Automatic estimates look for signals such as collagen, gelatin, or added free-form amino acids. Nutrition labels may not show enough detail, so you can adjust this.": "Automatiska uppskattningar letar efter tecken på kollagen, gelatin eller tillsatta fria aminosyror. Näringsdeklarationen kanske inte visar tillräckligt med information, så du kan ändra bedömningen.",
    "Enter nutrition values per 100 g or 100 ml as shown. We'll adjust them to your portion.": "Ange näringsvärden per 100 g eller 100 ml enligt förpackningen. Vi anpassar dem efter din portion.",
    "Add to today's log": "Lägg till i dagens logg",
    "QUICK ADD": "SNABBTILLÄGG",
    "Scan a barcode": "Skanna en streckkod",
    "Keep the barcode inside the guide in good light. If it looks blurry, hold the phone farther away and move slowly until it is sharp. You can also enter the barcode below.": "Håll streckkoden innanför ramen i bra ljus. Om bilden är suddig, håll telefonen lite längre bort och rör den långsamt tills koden blir skarp. Du kan även skriva in streckkoden nedan.",
    "Your camera is ready when you are.": "Kameran är redo när du är.",
    "Open camera": "Öppna kameran",
    "Open settings": "Öppna inställningar",
    "Main views": "Huvudvyer",
    "Calories consumed": "Intagna kalorier",
    "Protein consumed": "Intaget protein",
    "Carbohydrates consumed": "Intagna kolhydrater",
    "Fat consumed": "Intaget fett",
    "OR ENTER BARCODE": "ELLER ANGE STRECKKOD",
    "Barcode number": "Streckkod",
    "Look up": "Sök",
    "Product data comes from public food databases and may be incomplete.": "Produktuppgifter hämtas från offentliga matdatabaser och kan vara ofullständiga.",
    "MAKE IT YOURS": "GÖR APPEN PERSONLIG",
    "Settings": "Inställningar",
    "Appearance": "Utseende",
    "Account": "Konto",
    "Classic black": "Klassiskt svart",
    "Black & orange": "Svart och orange",
    "Girly Pop": "Girly Pop",
    "Create an account to sync your food log and goals across devices. You can keep using MacroTracker without signing in.": "Skapa ett konto för att synka matloggen och målen mellan enheter. Du kan fortsätta använda MacroTracker utan att logga in.",
    "Username": "Användarnamn",
    "Password": "Lösenord",
    "Sign in": "Logga in",
    "Create account": "Skapa konto",
    "Forgot password?": "Glömt lösenordet?",
    "Email for verification and recovery": "E-post för verifiering och återställning",
    "Usernames are 3–24 characters: letters, numbers, periods, underscores, or hyphens.": "Användarnamn ska vara 3–24 tecken: bokstäver, siffror, punkter, understreck eller bindestreck.",
    "Already have an account? Sign in": "Har du redan ett konto? Logga in",
    "Email": "E-post",
    "We'll send a password reset link if an account uses this email.": "Vi skickar en återställningslänk om adressen används av ett konto.",
    "Send recovery email": "Skicka återställningsmejl",
    "Back to sign in": "Tillbaka till inloggning",
    "New password": "Nytt lösenord",
    "Set new password": "Ange nytt lösenord",
    "Old device data": "Data från äldre enhet",
    "Data from an older version exists on this browser. It may belong to someone else. Review it only if you recognize it.": "Data från en äldre version finns i den här webbläsaren. Den kan tillhöra någon annan. Granska den bara om du känner igen den.",
    "Review old device data": "Granska data från äldre enhet",
    "Restoring adds foods to your guest log and keeps existing foods with matching IDs. Signing in later may sync them to that account. The old data stays on this device.": "Återställning lägger till mat i gästloggen och behåller befintliga poster med samma ID. Om du loggar in senare kan uppgifterna synkas till kontot. Den gamla datan finns kvar på den här enheten.",
    "Also restore available goals and profile, replacing current guest settings": "Återställ även tillgängliga mål och profil och ersätt nuvarande gästinställningar",
    "This is my data: restore to guest log": "Det här är min data: återställ till gästloggen",
    "Signed in": "Inloggad",
    "Your data syncs to your account.": "Dina uppgifter synkas till ditt konto.",
    "Country you live in": "Land du bor i",
    "Not set": "Inte angivet",
    "Set country": "Ange land",
    "Optional. Saved on this device and synced to your account when signed in. Name search currently shows products listed for Sweden regardless of this setting.": "Valfritt. Sparas på den här enheten och synkas till kontot när du är inloggad. Produktsökningen visar för närvarande svenska produkter oavsett det här valet.",
    "Save country": "Spara land",
    "Country saved.": "Land sparat.",
    "Retry sync": "Försök synka igen",
    "Download device data": "Ladda ner enhetsdata",
    "Save a private backup of this device's food logs and goals before resolving a sync conflict.": "Spara en privat säkerhetskopia av matloggen och målen på enheten innan du löser en synkkonflikt.",
    "Sign out": "Logga ut",
    "No allergies selected.": "Inga allergier valda.",
    "Estimated goals saved. You can edit them any time.": "Uppskattade mål sparade. Du kan ändra dem när som helst.",
    "Allergies saved.": "Allergier sparade.",
    "Weight and estimated goals updated.": "Vikt och uppskattade mål uppdaterades.",
    "Daily goals updated.": "Dagsmålen uppdaterades.",
    "Signed in. Your food log is synced.": "Inloggad. Matloggen har synkats.",
    "Signed out. Guest mode is ready.": "Utloggad. Gästläget är klart.",
    "Food removed from today's log.": "Maten togs bort från dagens logg.",
    "Check your serving amount and nutrition values.": "Kontrollera portionsmängden och näringsvärdena.",
    "This food is no longer in today's log.": "Maten finns inte längre i dagens logg.",
    "Product selection cleared. Check nutrition and allergens.": "Produktvalet rensades. Kontrollera näring och allergener.",
    "Extra nutrient details could not be loaded from USDA. Showing the values that were available.": "Extra näringsuppgifter kunde inte hämtas från USDA. Visar de värden som var tillgängliga.",
    "Product data can be incomplete or outdated. Always check the package for allergens.": "Produktuppgifter kan vara ofullständiga eller inaktuella. Kontrollera alltid förpackningen för allergener.",
    "Couldn't reach Open Food Facts or USDA FoodData Central. Check your connection and try again.": "Kunde inte nå Open Food Facts eller USDA FoodData Central. Kontrollera anslutningen och försök igen.",
    "We couldn't find complete nutrition for that barcode. You can add the food manually.": "Hittade inga fullständiga näringsvärden för streckkoden. Du kan lägga till maten manuellt.",
    "The scanner couldn't load. Check your internet connection or enter the barcode below.": "Skannern kunde inte läsas in. Kontrollera internetanslutningen eller ange streckkoden nedan.",
    "Couldn't load the barcode scanner. You can enter the barcode instead.": "Streckkodsskannern kunde inte läsas in. Du kan ange streckkoden manuellt.",
    "Camera access needs a secure connection (HTTPS). Enter the barcode number below.": "Kameraåtkomst kräver en säker anslutning (HTTPS). Ange streckkoden nedan.",
    "Starting camera…": "Startar kameran…",
    "Camera on — hold barcode in view": "Kameran är på — håll streckkoden i bild",
    "Couldn't stop the camera. Reload the page before trying again.": "Kameran kunde inte stängas av. Ladda om sidan innan du försöker igen.",
    "MacroTracker is updating. If it does not reload, refresh this page. Your saved data will not be cleared.": "MacroTracker uppdateras. Om sidan inte laddas om automatiskt, uppdatera den manuellt. Dina sparade uppgifter raderas inte.",
    "Unable to calculate goals. Check your profile details.": "Kunde inte beräkna målen. Kontrollera profiluppgifterna.",
    "Enter a valid birthdate that is not in the future.": "Ange ett giltigt födelsedatum som inte ligger i framtiden.",
    "Personalized estimates are for adults only. You can skip this and set goals manually.": "Personliga uppskattningar gäller bara vuxna. Du kan hoppa över detta och ange mål manuellt.",
    "Check your age, height, weight, and activity selections.": "Kontrollera valen för ålder, längd, vikt och aktivitet.",
    "Choose valid dates with the start on or before the end.": "Välj giltiga datum där startdatumet är samma som eller före slutdatumet.",
    "Summary copied. Paste it into ChatGPT if you want to share it.": "Sammanfattningen kopierades. Klistra in den i ChatGPT om du vill dela den.",
    "Clipboard access is unavailable. Copy the selected summary manually, then paste it into ChatGPT.": "Urklippet är inte tillgängligt. Kopiera sammanfattningen manuellt och klistra sedan in den i ChatGPT.",
    "Protein quality unknown": "Proteinkvalitet okänd",
    "Complete protein source estimate": "Uppskattad fullvärdig proteinkälla",
    "Lower-quality protein estimate": "Uppskattat protein med lägre kvalitet",
    "Lower-quality protein": "Protein med lägre kvalitet",
    "Good protein source": "Bra proteinkälla",
    "Possible collagen, gelatin, or added amino acids": "Möjligt kollagen, gelatin eller tillsatta aminosyror",
    "Complete protein source detected": "Fullvärdig proteinkälla identifierad",
    "Protein source could not be estimated": "Proteinkällan kunde inte uppskattas",
    "Marked as lower-quality": "Markerad som protein med lägre kvalitet",
    "Marked as complete/high-quality": "Markerad som fullvärdig proteinkälla",
    "Known product with added amino acids; check the current label": "Känd produkt med tillsatta aminosyror; kontrollera aktuell förpackning",
    "No image": "Ingen bild",
    "Brand unavailable": "Märke saknas",
    "Size unavailable": "Storlek saknas",
    "e.g. Greek yogurt": "t.ex. grekisk yoghurt",
    "e.g. Example Foods": "t.ex. Exempelmat",
    "Paste the product ingredients to improve the protein estimate": "Klistra in ingredienserna för att förbättra proteinuppskattningen",
    "Type the numbers under the barcode": "Skriv siffrorna under streckkoden",
    "Start typing a country": "Börja skriva ett land",
    "Choose a restaurant first.": "Välj en restaurang först.",
    "Enter at least two characters to search.": "Ange minst två tecken för att söka.",
    "Searching restaurant products…": "Söker efter restaurangprodukter…",
    "Searching Open Food Facts…": "Söker i Open Food Facts…",
    "Searching USDA and checking Swedish product listings…": "Söker i USDA och kontrollerar svenska produktlistningar…",
    "Enter a valid 8, 12, 13, or 14-digit barcode.": "Ange en giltig streckkod med 8, 12, 13 eller 14 siffror.",
    "That barcode didn't scan clearly. Keep it in view and try again.": "Streckkoden kunde inte läsas tydligt. Håll den i bild och försök igen.",
    "Neither product database could return a verified match. Check your connection, try again, or add the food manually.": "Ingen av produktdatabaserna kunde hitta en verifierad träff. Kontrollera anslutningen, försök igen eller lägg till maten manuellt.",
    "Couldn't search or verify Swedish products. Check your connection or enter the food manually.": "Kunde inte söka efter eller verifiera svenska produkter. Kontrollera anslutningen eller lägg till maten manuellt.",
    "No products with complete nutrition were found. Try another name or add the food manually.": "Hittade inga produkter med fullständiga näringsvärden. Prova ett annat namn eller lägg till maten manuellt.",
    "No Swedish-listed products with complete nutrition were found. Try another name or enter the food manually.": "Hittade inga svenskregistrerade produkter med fullständiga näringsvärden. Prova ett annat namn eller lägg till maten manuellt.",
    "Showing products listed for Sweden. Check the package and allergens.": "Visar produkter som registrerats i Sverige. Kontrollera förpackningen och allergenerna.",
    "Showing Swedish-listed products found through USDA. Check the package and allergens.": "Visar svenskregistrerade produkter från USDA. Kontrollera förpackningen och allergenerna.",
    "Showing Swedish-listed products found through USDA. Some listings could not be checked. Check the package and allergens.": "Visar svenskregistrerade produkter från USDA. Vissa listningar kunde inte kontrolleras. Kontrollera förpackningen och allergenerna.",
    "Restaurant changed. Search again and check the product details.": "Restaurangen ändrades. Sök igen och kontrollera produktuppgifterna.",
  };

  const swedishToEnglish = new Map(Object.entries(swedish).map(([english, translated]) => [translated, english]));
  const dynamicPatterns = [
    [/^Today, (.+)$/, "Idag, $1"],
    [/^(\d+) items?$/, "$1 livsmedel"],
    [/^Selected (.+)\. Check the suggested amount and nutrition against the package\.(.*)$/, "Valde $1. Kontrollera föreslagen mängd och näring mot förpackningen.$2"],
    [/^Selected (.+)\. No single-portion amount was identified; enter your amount\.$/, "Valde $1. Ingen portionsmängd hittades; ange mängden själv."],
    [/^(\d+(?:[.,]\d+)?) g estimated lower-quality protein$/, "$1 g uppskattat protein med lägre kvalitet"],
    [/^(.+) added to today's log\.$/, "$1 lades till i dagens logg."],
    [/^(.+) updated\.$/, "$1 uppdaterades."],
    [/^Data from (.+)$/, "Data från $1"],
    [/^Declared allergens: (.+)\.$/, "Deklarerade allergener: $1."],
    [/^Possible ingredient or trace match: (.+)\.$/, "Möjlig allergen i ingredienser eller spår: $1."],
    [/^No (.+) products with complete nutrition were found\. Try another item or add it manually\.$/, "Hittade inga produkter från $1 med fullständiga näringsvärden. Prova en annan maträtt eller lägg till den manuellt."],
    [/^Showing products identified as (.+)\. Check the package and allergens\.$/, "Visar produkter som identifierats som $1. Kontrollera förpackningen och allergenerna."],
    [/^No Swedish-listed products with complete nutrition were found\. Try another name or enter the food manually\.$/, "Hittade inga svenskregistrerade produkter med fullständiga näringsvärden. Prova ett annat namn eller lägg till maten manuellt."],
    [/^(.+): protein quality unknown: (.+)$/, "$1: proteinkvaliteten är okänd: $2"],
  ];
  const reverseDynamicPatterns = [
    [/^Idag, (.+)$/, "Today, $1"],
    [/^(\d+) livsmedel$/, "$1 items"],
    [/^Valde (.+)\. Kontrollera föreslagen mängd och näring mot förpackningen\.(.*)$/, "Selected $1. Check the suggested amount and nutrition against the package.$2"],
    [/^Valde (.+)\. Ingen portionsmängd hittades; ange mängden själv\.$/, "Selected $1. No single-portion amount was identified; enter your amount."],
    [/^(\d+(?:[.,]\d+)?) g uppskattat protein med lägre kvalitet$/, "$1 g estimated lower-quality protein"],
    [/^(.+) lades till i dagens logg\.$/, "$1 added to today's log."],
    [/^(.+) uppdaterades\.$/, "$1 updated."],
    [/^Data från (.+)$/, "Data from $1"],
    [/^Deklarerade allergener: (.+)\.$/, "Declared allergens: $1."],
    [/^Möjlig allergen i ingredienser eller spår: (.+)\.$/, "Possible ingredient or trace match: $1."],
    [/^Hittade inga produkter från (.+) med fullständiga näringsvärden\. Prova en annan maträtt eller lägg till den manuellt\.$/, "No $1 products with complete nutrition were found. Try another item or add it manually."],
    [/^Visar produkter som identifierats som (.+)\. Kontrollera förpackningen och allergenerna\.$/, "Showing products identified as $1. Check the package and allergens."],
  ];

  function normalizeCountry(country) {
    return String(country || "").trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z]/g, "");
  }

  function languageForCountry(country) {
    return ["sweden", "sverige", "se"].includes(normalizeCountry(country)) ? "sv" : "en";
  }

  function translateText(value, language) {
    if (language === "sv") {
      if (Object.hasOwn(swedish, value)) return swedish[value];
      for (const [pattern, replacement] of dynamicPatterns) {
        if (pattern.test(value)) return value.replace(pattern, replacement);
      }
      return value;
    }
    if (swedishToEnglish.has(value)) return swedishToEnglish.get(value);
    for (const [pattern, replacement] of reverseDynamicPatterns) {
      if (pattern.test(value)) return value.replace(pattern, replacement);
    }
    return value;
  }

  function isUserContent(node) {
    return Boolean(node.parentElement?.closest(
      "input, textarea, script, style, [data-user-content], #analytics-summary, #analytics-copy-fallback",
    ));
  }

  function translateNode(node, language) {
    if (node.nodeType === 3) {
      if (isUserContent(node)) return;
      const current = node.nodeValue;
      const trimmed = current.trim();
      const translated = translateText(trimmed, language);
      if (translated !== trimmed) node.nodeValue = current.replace(trimmed, translated);
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node;
    if (element.matches("script, style, [data-user-content]")) return;
    if (!element.matches("input, textarea")) {
      for (const child of element.childNodes) translateNode(child, language);
    }
    for (const attribute of ["placeholder", "title", "aria-label", "alt"]) {
      if (!element.hasAttribute(attribute)) continue;
      const current = element.getAttribute(attribute);
      const translated = translateText(current, language);
      if (translated !== current) element.setAttribute(attribute, translated);
    }
  }

  let observedDocument = null;
  let observer = null;
  let activeLanguage = null;
  function applyLanguage(document, language) {
    if (!document?.body || !document.documentElement) return;
    const selectedLanguage = language === "sv" ? "sv" : "en";
    document.documentElement.lang = selectedLanguage;
    document.title = translateText(document.title, selectedLanguage);
    if (observedDocument !== document || activeLanguage !== selectedLanguage) {
      translateNode(document.body, selectedLanguage);
      activeLanguage = selectedLanguage;
    }
    if (!observer && typeof root.MutationObserver === "function") {
      observedDocument = document;
      observer = new root.MutationObserver((records) => {
        const currentLanguage = observedDocument.documentElement.lang;
        for (const record of records) {
          if (record.type === "characterData") translateNode(record.target, currentLanguage);
          for (const added of record.addedNodes || []) translateNode(added, currentLanguage);
          if (record.type === "attributes") {
            const element = record.target;
            const current = element.getAttribute(record.attributeName);
            const translated = translateText(current, currentLanguage);
            if (translated !== current) element.setAttribute(record.attributeName, translated);
          }
        }
      });
      observer.observe(document.body, {
        childList: true, characterData: true, attributes: true,
        attributeFilter: ["placeholder", "title", "aria-label", "alt"], subtree: true,
      });
    }
  }

  root.MacroTrackerLocalization = Object.freeze({ applyLanguage, languageForCountry, translateText });
  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.MacroTrackerLocalization;
  }
})(globalThis);
