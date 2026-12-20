"""Indian common shares grouped for equal-weight industry breadth and rotation."""
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import re

import requests


SEED = Path(__file__).with_name("india_industries.json")
CRORE = 10_000_000
MIN_CAP = 1000 * CRORE
LOW_CAP = 5000 * CRORE
COLUMNS = ["name", "description", "type", "typespecs", "exchange", "market_cap_basic",
           "close", "currency", "sector", "industry", "time", "isin"]

# Keep different economic drivers separate even when the provider uses one label.
FAMILIES = {
    "Aerospace & Defence": "Aerospace & Defense",
    "Private Banks": "Regional Banks|Major Banks|Savings Banks",
    "NBFCs": "Finance/Rental/Leasing",
    "Holding Companies": "Financial Conglomerates|Miscellaneous",
    "Brokers & Exchanges": "Investment Banks/Brokers|Financial Publishing/Services",
    "AMCs & Wealth": "Investment Managers",
    "Insurance": "Life/Health Insurance|Multi-Line Insurance|Specialty Insurance|Insurance Brokers/Services",
    "IT Services": "Information Technology Services|Data Processing Services",
    "Software Products": "Packaged Software",
    "Internet Platforms": "Internet Retail|Internet Software/Services",
    "Telecom Services": "Major Telecommunications|Wireless Telecommunications|Specialty Telecommunications",
    "Telecom Equipment": "Computer Communications|Telecommunications Equipment",
    "Electronics & EMS": "Semiconductors|Electronic Components|Electronic Production Equipment|Computer Peripherals|Electronics Distributors",
    "Power Equipment": "Electrical Products|Electronic Equipment/Instruments",
    "Power Utilities": "Electric Utilities",
    "Renewable Power": "Alternative Power Generation",
    "Machinery": "Industrial Machinery|Trucks/Construction/Farm Machinery",
    "Engineering & EPC": "Engineering & Construction|Environmental Services",
    "Industrial Products": "Industrial Conglomerates|Miscellaneous Manufacturing",
    "Forgings & Metal Products": "Metal Fabrication",
    "Autos": "Motor Vehicles",
    "Auto Components": "Auto Parts: OEM",
    "Tyres": "Automotive Aftermarket",
    "Pharmaceuticals": "Pharmaceuticals: Major|Pharmaceuticals: Other|Pharmaceuticals: Generic",
    "Biotech & CDMO": "Biotechnology",
    "Hospitals": "Hospital/Nursing Management",
    "Diagnostics": "Medical/Nursing Services",
    "Medical Devices & Supplies": "Medical Distributors|Medical Specialties|Drugstore Chains",
    "Non-Ferrous Metals & Mining": "Other Metals/Minerals|Aluminum|Precious Metals",
    "Cement": "Construction Materials",
    "Building Products": "Building Products|Forest Products",
    "Real Estate": "Real Estate Development|Homebuilding",
    "Oil Exploration & Services": "Integrated Oil|Oil & Gas Production|Contract Drilling|Oilfield Services/Equipment",
    "Refining & Lubricants": "Oil Refining/Marketing",
    "Gas Utilities": "Gas Distributors|Oil & Gas Pipelines",
    "Agrochemicals": "Chemicals: Agricultural",
    "Specialty Chemicals": "Chemicals: Specialty|Chemicals: Major Diversified|Industrial Specialties",
    "Agriculture & Milling": "Agricultural Commodities/Milling",
    "Packaged Foods": "Food: Major Diversified|Food: Specialty/Candy|Beverages: Non-Alcoholic",
    "Dairy & Animal Products": "Food: Meat/Fish/Dairy|Food Distributors",
    "Alcohol": "Beverages: Alcoholic",
    "Personal & Home Care": "Household/Personal Care",
    "Jewellery & Watches": "Other Consumer Specialties",
    "Home & Lifestyle": "Home Furnishings|Recreational Products",
    "Appliances": "Electronics/Appliances",
    "Retail": "Department Stores|Discount Stores|Specialty Stores|Food Retail|Apparel/Footwear Retail|Catalog/Specialty Distribution|Electronics/Appliance Stores",
    "Apparel & Footwear": "Apparel/Footwear",
    "Textiles": "Textiles|Consumer Sundries",
    "Paper & Stationery": "Pulp & Paper|Office Equipment/Supplies",
    "Packaging": "Containers/Packaging|Commercial Printing/Forms",
    "Media & Entertainment": "Movies/Entertainment|Broadcasting|Cable/Satellite TV|Publishing: Newspapers|Advertising/Marketing Services|Publishing: Books/Magazines",
    "Hotels & Resorts": "Hotels/Resorts/Cruise lines",
    "Travel Services": "Other Consumer Services",
    "Airlines & Airports": "Airlines",
    "Ports & Shipping": "Marine Shipping|Other Transportation",
    "Logistics": "Air Freight/Couriers|Railroads|Trucking",
    "Business Services": "Miscellaneous Commercial Services|Personnel Services",
    "Trading & Distribution": "Wholesale Distributors",
}

# Primary business takes precedence. Themes may still include the same name.
EXCEPTIONS = {
    "PSU Banks": "SBIN PNB BANKBARODA CANBK BANKINDIA INDIANB MAHABANK UNIONBANK UCOBANK IOB CENTRALBK PSB",
    "Small Finance Banks": "AUBANK UJJIVANSFB EQUITASBNK JSFB ESAFSFB UTKARSHBNK SURYODAY CAPITALSFB",
    "Housing Finance": "BAJAJHFL LICHSGFIN HUDCO PNBHOUSING AADHARHFC SAMMAANCAP CANFINHOME HOMEFIRST AAVAS APTUS INDIASHLTR REPCOHOME",
    "Infrastructure Finance": "PFC RECLTD IRFC IREDA IFCI PFS",
    "NBFCs": "JIOFIN ABCAPITAL INCRDFIN SGFIN ARCIL",
    "Holding Companies": "CHOLAHLDNG TATAINVEST JSWHL SUMMITSEC JPOLYINVST VHL KAMAHOLD BBTC GODREJIND INDPRUD BLIL RTNINDIA TEXINFRA",
    "Brokers & Exchanges": "GROWW ANGELONE CDSL NSDL BSE NSE MCX CAMS KFINTECH IEX CRISIL CHOICEIN ASHIKAG",
    "AMCs & Wealth": "ABSLAMC",
    "Trading & Distribution": "MRUTR SGMART ARIS",
    "Agriculture & Milling": "SHRIAHIMSA",
    "Airlines & Airports": "GMRAIRPORT",
    "Education": "PWL NIITMTS JKSHAH SEIL CRIZAC",
    "Medical Devices & Supplies": "ANONDITA 3BBLACKBIO",
    "Packaged Foods": "VINCOFE",
    "Power Equipment": "MARINE SELECTRIC",
    "Fintech & Payments": "PAYTM PINELABS MOBIKWIK CCAVENUE ZAGGLE NPST FIBE MONEYVIEW KISSHT",
    "Insurance": "MEDIASSIST POLICYBZR",
    "Aerospace & Defence": "DATAPATTNS ZENTEC ASTRAMICRO AVANTEL NIBE DCXINDIA PTCIL AZAD DYNAMATECH UNIMECH APOLLO ROSSTECH CFF AXISCADES",
    "Shipbuilding": "MAZDOCK GRSE COCHINSHIP SWANDEF",
    "Rail Equipment & Projects": "TITAGARH JWL TEXRAIL KERNEX QUADFUTURE BEML RVNL IRCON RITES AIRFLOA",
    "Solar Equipment": "WAAREEENER PREMIERENE EMMVEE KARAMTARA UTLSOLAR VIKRAMSOLR WEBELSOLAR INA ALPEXSOLAR SAATVIKGL ONIXSOLAR BORORENEW SWSOLAR ORIANA",
    "Renewable Power": "ACMESOLAR",
    "Wind Equipment & Services": "SUZLON INOXWIND INOXGREEN KPEL",
    "Batteries & Charging": "EXIDEIND ARE&M HBLENGINE EVEREADY EXICOM SERVOTECH",
    "Cables & Wires": "POLYCAB KEI RRKABEL FINCABLES APARINDS UNIVCABLES DIACABS KSHINTL PRECWIRE RAMRAT ORIENTCABL LASERPOWER LUMINO PARACABLES VMARCIND VIDYAWIRES",
    "Electronics & EMS": "AMBER EPACK IKIO MOSCHIP EBGNG PRIZOR",
    "IT Services": "LTM HAPPSTMNDS MPHASIS HEXT ZENSARTECH BSOFT LTTS KPITTECH CYIENT TAALTECH DATAMATICS LATENTVIEW INDGN BLUECLOUDS",
    "Software Products": "MAPMYINDIA NUCLEUS RAMCOSYS",
    "Internet Platforms": "ETERNAL SWIGGY MEESHO FIRSTCRY URBANCO",
    "Telecom Services": "INDUSTOWER GTLINFRA NELCO PACEDIGITK",
    "Telecom Equipment": "HFCL STLTECH ITI VINDHYATEL",
    "Water Infrastructure": "WABAG IONEXCHANG EIEL EMSLIMITED SPMLINFRA JASH",
    "Roads & Highways": "IRB GRINFRA CEIGALL DBL PNCINFRA ASHOKA KNRCON HGINFRA",
    "Transmission EPC": "KEC KPIL TRANSRAILL TECHNOE BAJEL JYOTISTRUC SKIPPER",
    "Engineering & EPC": "NCC GHVINFRA",
    "Machinery": "CUMMINSIND ESCORTS SANGHVIMOV JYOTICNC KIRLOSENG ELECON PRAJIND",
    "Pumps": "KSB KIRLOSBROS SHAKTIPUMP WPIL OSWALPUMPS ROTO GKENERGY",
    "Bearings": "SKFINDIA SKFINDUS SCHAEFFLER TIMKEN NRBBEARING HARSHA",
    "Forgings & Metal Products": "BALUFORGE",
    "Two Wheelers": "BAJAJ_AUTO TVSMOTOR HEROMOTOCO ATHERENERG OLAELEC ZELIO EICHERMOT",
    "Commercial Vehicles": "ASHOKLEY TMCV OLECTRA SMLMAH ATULAUTO FORCEMOT KETOMOTORS",
    "Auto Components": "OBSCP MILEGEARS ENDURANCE TIINDIA DHOOTTRANS LGBBROSLTD SANDHAR JTEKTINDIA BANCOINDIA HEROMOTORS SUBROS TALBROAUTO FMGOETZE CRAFTSMAN",
    "Steel": "SHYAMMETL",
    "Steel Pipes": "WELCORP MANINDS APLAPOLLO JINDALSAW RATNAMANI MAHSEAMLES VENUSPIPES ELECTCAST JTLIND HITECH GANDHITUBE",
    "Non-Ferrous Metals & Mining": "GMDCLTD CMRGREEN",
    "Plastics & Pipes": "SUPREMEIND ASTRAL FINPIPE APOLLOPIPE PRINCEPIPE JISLJALEQS KINGFA SHAILY",
    "Building Products": "CERA CARYSIL ASAHIINDIA",
    "Industrial Products": "CARBORUNIV GRINDWELL VESUVIUS GRAPHITE MONOLITH ETL",
    "Flexible Offices": "WEWORK SMARTWORKS INDIQUBE AWFIS EFCIL",
    "Real Estate": "UNITECH MIIL",
    "Refining & Lubricants": "IOC GULFOILLUB",
    "Fertilisers": "FACT DEEPAKFERT PARADEEP RCF GSFC NFL SPIC MBAPL KRISHANA COROMANDEL CHAMBLFERT GNFC",
    "Agrochemicals": "PIIND DHANUKA SHARDACROP",
    "Paints": "ASIANPAINT BERGEPAINT KANSAINER JSWDULUX INDIGOPNTS SIRCA SHALPAINTS",
    "Bulk Chemicals": "TATACHEM EPIGRAL GUJALKALI DCW CHEMPLASTS GHCL MANALIPETC TGVSL",
    "Specialty Chemicals": "ATUL GALAXYSURF YASHO INOVSYNTH",
    "Sugar & Ethanol": "BALRAMCHIN TRIVENI RENUKA DALMIASUG BAJAJHIND BANARISUG AVADHSUGAR UTTAMSUGAR DHAMPURSUG DBOL EIDPARRY TRUALT",
    "Alcohol": "SULA PICCADIL",
    "Dairy & Animal Products": "AVANTIFEED VENKEYS SKMEGGPROD",
    "Personal & Home Care": "HONASA",
    "Jewellery & Watches": "KALYANKJIL LALITHAA BLUESTONE PNGJL AUGMONT DPABHUSHAN MOTISONS ETHOSLTD KHAZANCHI ASTAR",
    "Home & Lifestyle": "VIPIND SAFARI HAWKINCOOK BOROLTD WAKEFIT ALLTIME",
    "Appliances": "VOLTAS BLUESTARCO HAVELLS VGUARD CROMPTON SYMPHONY ICEMAKE",
    "Retail": "LENSKART MANYAVAR",
    "Packaging": "MOLDTKPAC POLYPLEX",
    "Travel Services": "TBOTEK IXIGO",
    "Ports & Shipping": "JSWINFRA SCI KMEW",
    "Logistics": "SHADOWFAX SHIPROCKET SKYWAYS NAVKARCORP BLACKBUCK AEGISLOG",
    "Business Services": "CMSINFO BLS RENTOMOJO GYFTR",
    "Hospitals": "AGARWALEYE NEPHROPLUS",
    "Biotech & CDMO": "SYNGENE SAILIFE CONCORDBIO DIVISLAB LAURUSLABS PPLPHARMA ACUTAAS NEULANDLAB COHANCE ONESOURCE BLUEJET WINDLAS DCAL VIMTALABS",
    "Pharma APIs": "ALIVUS SUPRIYA SOLARA AARTIDRUGS IOLCP HIKAL SMSPHARMA INDSWFTLAB BAJAJHCARE AARTIPHARM",
}
BY_LABEL = {label: group for group, labels in FAMILIES.items() for label in labels.split("|")}
BY_SYMBOL = {code: group for group, symbols in EXCEPTIONS.items() for code in symbols.split()}


def parse_screen(payload):
    rows = payload["data"]
    if not rows or len(rows) != payload["totalCount"]:
        raise ValueError("Incomplete India screen")
    stamp, n = Counter(row["d"][10] for row in rows).most_common(1)[0]
    if not stamp or n < .90 * len(rows):
        raise ValueError("India listings are still updating")
    selected = {}
    dual = Counter()
    for row in rows:
        symbol, name, kind, specs, ex, cap, _, currency, _, label, when, isin = row["d"]
        if (when != stamp or ex not in ("NSE", "BSE") or currency != "INR"
                or kind != "stock" or specs != ["common"] or row["s"] != f"{ex}:{symbol}"
                or not re.fullmatch(r"[A-Z0-9_&-]+", symbol) or not label
                or not re.fullmatch(r"INE[A-Z0-9]{9}", isin or "")
                or not cap or not math.isfinite(cap) or cap < MIN_CAP):
            continue
        # Trust units can appear as common shares, even under utilities or EPC.
        if (label == "Real Estate Investment Trusts" or
                label == "Investment Trusts/Mutual Funds" and symbol not in BY_SYMBOL or
                re.search(r"\b(?:infra(?:structure)? trust|invit|trust units)\b", name or "", re.I)):
            continue
        dual[ex] += 1
        if isin in selected and ex != "NSE":
            continue
        code = symbol.replace("&", "_").replace("-", "_")
        group = BY_SYMBOL.get(symbol, BY_SYMBOL.get(code, BY_LABEL.get(label, label)))
        selected[isin] = (f"{ex}:{code}", [int(cap), group])
    if len(rows) > 1000 and min(dual["NSE"], dual["BSE"]) < .35 * len(rows):
        raise ValueError("Incomplete exchange coverage")
    return dict(day=datetime.fromtimestamp(stamp, timezone.utc).date().isoformat(),
                stocks=dict(sorted(selected.values())))


def groups(screen):
    members = defaultdict(list)
    for tv, (cap, group) in screen["stocks"].items():
        if cap >= MIN_CAP:
            members[group].append(tv)
    return [{"name": name, "symbols": sorted(members[name])} for name in sorted(members)]


def low_caps(screen):
    return {tv: int(cap // CRORE) for tv, (cap, _) in screen["stocks"].items()
            if MIN_CAP <= cap < LOW_CAP}


def validate(screen, previous):
    stocks = screen["stocks"]
    if not isinstance(stocks, dict) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", screen["day"]):
        raise ValueError("Invalid India industry data")
    for tv, (cap, name) in stocks.items():
        if (not re.fullmatch(r"(NSE|BSE):[A-Z0-9_]+", tv) or not math.isfinite(cap)
                or cap < MIN_CAP or not isinstance(name, str) or not name.strip()):
            raise ValueError("Invalid India industry member")
    if (sum(t.startswith("NSE:") for t in stocks) < 1000 or not any(t.startswith("BSE:") for t in stocks)
            or len(groups(screen)) < 50 or screen["day"] < previous["day"]
            or len(stocks) < .85 * len(previous["stocks"])):
        raise ValueError("Incomplete or outdated India industry list")


def screen(path, fetch):
    """Return the latest usable screen and an optional refresh warning."""
    previous = json.loads(SEED.read_text(encoding="utf8"))
    if path.exists():
        try:
            local = json.loads(path.read_text(encoding="utf8"))
            validate(local, previous)
            previous = local
        except (OSError, TypeError, ValueError, KeyError):
            pass
    if not fetch:
        return previous, None
    try:
        response = requests.post("https://scanner.tradingview.com/india/scan", timeout=(6, 30), json={
            "filter": [dict(left="exchange", operation="in_range", right=["NSE", "BSE"]),
                       dict(left="market_cap_basic", operation="egreater", right=MIN_CAP)],
            "columns": COLUMNS, "sort": dict(sortBy="market_cap_basic", sortOrder="desc"),
            "range": [0, 8000]})
        response.raise_for_status()
        fresh = parse_screen(response.json())
        validate(fresh, previous)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(fresh, separators=(",", ":")), encoding="utf8")
        tmp.replace(path)
        return fresh, None
    except (requests.RequestException, OSError, TypeError, ValueError, KeyError, IndexError) as exc:
        return previous, f'Kept India industries from {previous["day"]}. {exc}'
