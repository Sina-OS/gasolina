"""Environment variables and HTTP headers for CNE/CRE fuel extraction."""
import os

from dotenv import load_dotenv

load_dotenv()

gasolina_api_rest: str = os.getenv(
    "GASOLINA_API_REST",
    "https://api-reportediario.cne.gob.mx/api/EstacionServicio/Petroliferos",
).replace(".cre.gob.mx", ".cne.gob.mx")

# Official CRE / CNE public XML registry of station permits & declared coordinates (Acuerdo A/041/2018)
cne_places_xml_url: str = os.getenv(
    "CNE_PLACES_XML_URL",
    "https://publicacionexterna.azurewebsites.net/publicaciones/places",
)

gasolineras_ubi: str = os.getenv(
    "GASOLINERAS_UBI",
    "https://gasolinamexico.com.mx/estados",
)

cne_refer: str = os.getenv(
    "CNE_REFER",
    "https://www.cne.gob.mx/ConsultaPrecios/GasolinasyDiesel/GasolinasyDiesel.html",
).replace(".cre.gob.mx", ".cne.gob.mx")

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "es-MX,es;q=0.9",
}
