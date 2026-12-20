"""Stable US peer groups for the screened Nasdaq and NYSE universe."""
from collections import defaultdict


# Each primary industry belongs to one sector. A stock can also appear in many
# independent themes. An empty source list denotes a split by ticker below.
CLASSIFICATION = {
    "Chips & Hardware": {
        "Semiconductors": "Semiconductors",
        "Chip Equipment": "",
        "Memory & Storage": "",
        "Quantum Computing": "",
        "Servers & Devices": "Computer Peripherals|Computer Processing Hardware",
        "Network Equipment": "Computer Communications|Telecommunications Equipment",
        "Optical Components": "",
        "Electronics & Components": "Electronic Components|Electronic Production Equipment",
        "Electronic Instruments": "Electronic Equipment/Instruments",
    },
    "Software & Internet": {
        "Enterprise Software": "Packaged Software",
        "Cloud & Data Platforms": "",
        "Cybersecurity": "",
        "IT Services": "Data Processing Services|Information Technology Services",
        "Internet Platforms": "Internet Software/Services",
        "Advertising Technology": "Advertising/Marketing Services",
    },
    "Financials": {
        "Major Banks": "Major Banks",
        "Regional Banks": "Regional Banks|Savings Banks",
        "Credit & Lending": "Finance/Rental/Leasing",
        "Payments": "",
        "Brokers & Exchanges": "Investment Banks/Brokers",
        "Asset Management": "Investment Managers",
        "Investment & Holding Companies": "Financial Conglomerates|Investment Trusts/Mutual Funds",
        "Financial Data & Ratings": "Financial Publishing/Services",
        "Digital Assets": "",
        "Life & Health Insurance": "Life/Health Insurance",
        "Property & Diversified Insurance": "Property/Casualty Insurance|Multi-Line Insurance|Specialty Insurance",
        "Insurance Brokers": "Insurance Brokers/Services",
    },
    "Real Estate": {
        "Property Services & Development": "Real Estate Development",
        "REITs": "Real Estate Investment Trusts",
        "Digital Infrastructure REITs": "",
        "Healthcare REITs": "",
        "Residential REITs": "",
    },
    "Healthcare": {
        "Pharmaceuticals": "Pharmaceuticals: Major|Pharmaceuticals: Other|Pharmaceuticals: Generic",
        "Biotechnology": "Biotechnology",
        "Medical Devices": "Medical Specialties",
        "Life Science Tools": "",
        "Diagnostics & Lab Services": "Services to the Health Industry",
        "Medical Distribution": "Medical Distributors|Drugstore Chains",
        "Hospitals & Care Services": "Hospital/Nursing Management|Medical/Nursing Services",
        "Managed Care": "Managed Health Care",
    },
    "Industrials": {
        "Industrial Machinery": "Industrial Machinery|Industrial Conglomerates",
        "Tools & Industrial Products": "Miscellaneous Manufacturing|Tools & Hardware|Metal Fabrication",
        "Electrical Equipment": "Electrical Products",
        "Heating & Cooling": "",
        "Heavy Equipment": "Trucks/Construction/Farm Machinery",
        "Engineering & Construction": "Engineering & Construction",
        "Environmental Services": "Environmental Services",
        "Equipment Rental": "",
        "Industrial Distribution": "Wholesale Distributors|Electronics Distributors",
    },
    "Aerospace & Space": {
        "Aerospace & Defense": "Aerospace & Defense",
        "Space & Satellites": "",
    },
    "Transportation": {
        "Airlines": "Airlines",
        "Logistics & Freight": "Air Freight/Couriers|Other Transportation",
        "Railroads": "Railroads",
        "Trucking": "Trucking",
        "Shipping": "Marine Shipping",
    },
    "Energy": {
        "Oil & Gas Producers": "Integrated Oil|Oil & Gas Production",
        "Pipelines & LNG": "Oil & Gas Pipelines",
        "Refining": "Oil Refining/Marketing",
        "Oilfield Services": "Contract Drilling|Oilfield Services/Equipment",
        "Coal": "Coal",
        "Solar Equipment": "",
        "Nuclear Equipment & Fuel": "",
    },
    "Utilities": {
        "Electric Power": "Electric Utilities|Alternative Power Generation",
        "Gas Utilities": "Gas Distributors",
        "Water Utilities": "Water Utilities",
    },
    "Materials": {
        "Precious Metals": "Precious Metals",
        "Base Metals & Mining": "Other Metals/Minerals|Aluminum",
        "Steel": "Steel",
        "Agricultural Chemicals": "Chemicals: Agricultural",
        "Chemicals": "Chemicals: Major Diversified|Chemicals: Specialty|Industrial Specialties",
        "Construction Materials": "Construction Materials|Forest Products",
        "Packaging & Paper": "Containers/Packaging|Pulp & Paper",
    },
    "Consumer Goods": {
        "Automakers": "Motor Vehicles",
        "Auto Components": "Auto Parts: OEM|Automotive Aftermarket",
        "Homebuilders": "Homebuilding",
        "Building Products": "Building Products",
        "Appliances & Furnishings": "Home Furnishings|Electronics/Appliances|Office Equipment/Supplies",
        "Leisure Products": "Recreational Products",
        "Apparel & Footwear": "Apparel/Footwear|Textiles",
    },
    "Consumer Staples": {
        "Food Producers": "Food: Major Diversified|Food: Meat/Fish/Dairy|Food: Specialty/Candy",
        "Agriculture & Food Supply": "Agricultural Commodities/Milling|Food Distributors",
        "Beverages": "Beverages: Alcoholic|Beverages: Non-Alcoholic",
        "Tobacco": "Tobacco",
        "Household & Personal Care": "Household/Personal Care|Consumer Sundries",
    },
    "Retail": {
        "E-Commerce": "Internet Retail",
        "Food & General Retail": "Department Stores|Discount Stores|Food Retail",
        "Apparel Retail": "Apparel/Footwear Retail",
        "Home Improvement": "Home Improvement Chains",
        "Auto Retail": "",
        "Specialty Retail": "Specialty Stores|Electronics/Appliance Stores",
    },
    "Travel & Leisure": {
        "Restaurants": "Restaurants",
        "Hotels & Travel": "Hotels/Resorts/Cruise lines",
        "Casinos & Gaming": "Casinos/Gaming",
        "Consumer Services": "Other Consumer Services",
    },
    "Media & Telecom": {
        "Telecom & Cable": "Major Telecommunications|Specialty Telecommunications|Wireless Telecommunications|Cable/Satellite TV",
        "Media & Entertainment": "Movies/Entertainment|Broadcasting|Media Conglomerates|Publishing: Newspapers|Publishing: Books/Magazines",
    },
    "Business Services": {
        "Business Services": "Miscellaneous Commercial Services|Commercial Printing/Forms",
        "Staffing & Payroll": "Personnel Services",
        "Education": "",
    },
}

# Overrides are for the primary business only. In particular, participation
# in the AI, cloud or robotics theme does not make a company a software peer.
OVERRIDES = {
    "Chip Equipment": "AMAT LRCX KLAC TER AMKR FORM MKSI ENTG AEHR VECO PLAB NVMI CAMT ONTO ACLS KLIC ACMR UCTT ICHR COHU",
    "Memory & Storage": "MU STX WDC SNDK RMBS NTAP QMCO P",
    "Quantum Computing": "IONQ RGTI QBTS QUBT INFQ HQ QNT",
    "Servers & Devices": "AAPL DELL HPE SMCI HPQ CRSR",
    "Network Equipment": "ANET EXTR CSCO CIEN NTGR",
    "Optical Components": "COHR AAOI LITE FN MTSI IPGP LASR",
    "Electronics & Components": "TEL JBL APH FLEX GLW",
    "Cloud & Data Platforms": "CRWV NBIS SNOW DDOG MDB DOCN NET FSLY ESTC DT PLTR NTNX CFLT AKAM APLD IREN CORZ WULF",
    "Cybersecurity": "PANW CRWD FTNT CHKP ZS OKTA S TENB QLYS RBRK VRNS CYBR RPD GEN OSPN SAIL NTSK",
    "Enterprise Software": "WDAY PEGA VEEV GWRE BSY BOX APPF",
    "IT Services": "LDOS SAIC BAH PSN KD",
    "Internet Platforms": "GOOG GOOGL META PINS RDDT",
    "Advertising Technology": "APP TTD PUBM MGNI ZETA DSP NEXN",
    "Payments": "V MA PYPL XYZ FOUR FISV GPN FIS BILL WEX CPAY EEFT TOST DLO MQ FLYW RELY PAY EVTC GDOT ACIW",
    "Credit & Lending": "AXP AFRM SOFI KLAR NU DAVE PGY",
    "Digital Assets": "COIN GLXY MSTR CRCL BMNR RIOT CLSK MARA HUT BLSH",
    "Brokers & Exchanges": "MS RJF ETOR",
    "Financial Data & Ratings": "MSCI VRSK TRI",
    "Life & Health Insurance": "MET AFL LNC GL SLF UNM CNO PFG",
    "Property Services & Development": "CIGI CSGP Z ZG",
    "Digital Infrastructure REITs": "AMT CCI SBAC EQIX DLR IRM",
    "Healthcare REITs": "WELL VTR OHI DOC CTRE SBRA AHR HR",
    "Residential REITs": "EQR AVB ESS MAA CPT UDR INVH AMH SUI ELS AIV",
    "Life Science Tools": "TMO DHR A WAT MTD BRKR BIO QGEN RVTY CRL ICLR MEDP AVTR ILMN IQV TXG RGEN",
    "Diagnostics & Lab Services": "LH DGX GH NTRA VCYT CDNA GRAL WGS FLGT NEO",
    "Managed Care": "CVS",
    "Biotechnology": "VRTX REGN BIIB ALNY",
    "Electrical Equipment": "VRT GEV ETN NVT BE POWL HUBB GNRC",
    "Heating & Cooling": "TT JCI MOD AAON CARR LII",
    "Heavy Equipment": "OSK FSS BLBD",
    "Equipment Rental": "URI WSC HRI AER WLFC MGRC",
    "Space & Satellites": "RKLB LUNR ASTS IRDM PL VSAT GSAT FLY BKSY SPCX TSAT MDA",
    "Aerospace & Defense": "WWD CAE",
    "Pipelines & LNG": "TRGP HESM CQP EE",
    "Oil & Gas Producers": "TPL VNOM BSM KRP PBT DMLP SBR",
    "Precious Metals": "AUGO GOLD",
    "Oilfield Services": "WFRD OII PTEN WTTR",
    "Solar Equipment": "FSLR ENPH SEDG NXT ARRY SHLS",
    "Nuclear Equipment & Fuel": "CCJ LEU OKLO BWXT SMR NNE UEC",
    "Gas Utilities": "UGI",
    "Auto Components": "BWA APTV",
    "Auto Retail": "CVNA ORLY AZO CPRT PAG KMX LAD AN RUSHB RUSHA ABG GPI AAP SAH GPC",
    "E-Commerce": "SHOP DASH CART W",
    "Food & General Retail": "COST WMT TGT BJ PSMT",
    "Agriculture & Food Supply": "PFGC",
    "Hotels & Travel": "BKNG EXPE ABNB MMYT UBER LYFT VAC",
    "Casinos & Gaming": "DKNG CHDN RRR MCRI",
    "Telecom & Cable": "KYIV",
    "Media & Entertainment": "NFLX SPOT WMG RBLX TTWO IMAX",
    "Staffing & Payroll": "PAYX ADP PAYC PCTY TNET NSP",
    "Education": "DUOL LRN LAUR LOPE PRDO STRA AFYA APEI UTI LINC",
}

QUICK_SECTORS = {"Chips & Hardware", "Software & Internet", "Financials", "Healthcare", "Energy", "Industrials"}
BY_SOURCE = {raw: name for groups in CLASSIFICATION.values()
             for name, labels in groups.items() for raw in labels.split("|") if raw}
BY_SYMBOL = {symbol: name for name, symbols in OVERRIDES.items() for symbol in symbols.split()}
BY_INDUSTRY = {name: sector for sector, groups in CLASSIFICATION.items() for name in groups}


def classify(stocks):
    """Apply current rules to raw cached rows as well as first-time downloads."""
    result = {}
    for tv, row in stocks.items():
        label = row["industry"]
        name = BY_SYMBOL.get(tv.split(":")[1], BY_SOURCE.get(label, label))
        result[tv] = dict(row, sector=BY_INDUSTRY.get(name, row["sector"]), industry=name)
    return result


def groups(stocks, key):
    members = defaultdict(list)
    for tv, row in stocks.items():
        members[row[key]].append(tv)
    return [dict(name=name, symbols=sorted(tickers)) for name, tickers in sorted(members.items())
            if len(tickers) >= 3]
