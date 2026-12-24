"""
Relevé La Banque Postale fictif (compte courant + livret), texte sélectionnable.
Mise en page calquée sur un relevé réel ; noms, comptes, montants inventés.

    pip install reportlab
    python3 scripts/fixtures/make-releve-lbp-fictif.py [sortie.pdf]
"""

import sys

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

OUT = sys.argv[1] if len(sys.argv) > 1 else "src/import/__fixtures__/releve-lbp-fictif.pdf"

pdfmetrics.registerFont(TTFont("Sans", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))
pdfmetrics.registerFont(TTFont("SansB", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"))

BLUE = HexColor("#16325c")
LIGHT = HexColor("#2c6fdb")
GREY = HexColor("#888888")
W, H = A4
X_DATE, X_OPS, X_DEBIT, X_CREDIT = 52, 100, 470, 560

HOLDER = "MME EXEMPLE CLAIRE"

# (date, [libellé…], débit, crédit)
COURANT_P1 = [
    ("29/12", ["VIREMENT DE CPAM 77", "263620000001 263620000001 REFERENCE : 0000000000000001"], None, "45,60"),
    ("30/12", ["\u25b6 COTISATION TRIMESTRIELLE", "DE VOTRE FORMULE DE COMPTE"], "23,10", None),
    ("31/12", ["VIREMENT DE M EXEMPLE CLAIRE", "Cotisation CC  Cotisation CC  REFERENCE : 0000000000000002"], None, "7,00"),
    ("02/01", ["ACHAT CB PHARMACIE DU PARC", "CARTE NUMERO 000"], "18,40", None),
    ("05/01", ["PRELEVEMENT DE MACIF", "ASSURANCE HABITATION REF 000000000"], "42,17", None),
    ("06/01", ["VIREMENT DE HARMONIE MUTUELLE", "PRESTATIONS SANTE 0000000000 REFERENCE : 0000000000000003"], None, "12,30"),
    ("08/01", ["VIREMENT INSTANTANE A", "EXEMPLE CLAIRE  Remboursements cpam"], "45,60", None),
    ("12/01", ["VIREMENT DE CPAM 77", "264000000002 264000000002 REFERENCE : 0000000000000004"], None, "16,10"),
    ("14/01", ["VIREMENT INSTANTANE WERO DE", "DUPONT TEST  raclette"], None, "15,00"),
    ("15/01", ["\u25b6 MINIMUM FORFAITAIRE TRIMESTRIEL", "D'UTILISATION DU DECOUVERT"], "3,00", None),
    ("15/01", ["\u25b6 AVANTAGE SEUIL DE NON-PERCEPTION", "D'AGIOS"], None, "3,00"),
    ("20/01", ["ACHAT CB LABO BIOLOGIE TEST", "CARTE NUMERO 000"], "9,80", None),
]
COURANT_P2 = [
    ("26/01", ["VIREMENT DE M EXEMPLE CLAIRE", "AVANCE TEST  REFERENCE : 0000000000000005"], None, "1 200,00"),
    ("27/01", ["VIREMENT INSTANTANE A", "EXEMPLE CLAIRE  Avance test"], "1 200,00", None),
    ("27/01", ["VIREMENT DE CPAM 75", "264100000003 264100000003 REFERENCE : 0000000000000006"], None, "27,00"),
]
EPARGNE = [
    ("05/01", ["VIREMENT DE CPAM 77", "DATE DE VALEUR : 05 01 2027  leurre epargne"], None, "99,99"),
    ("06/01", ["VIREMENT DE M EXEMPLE CLAIRE", "DATE DE VALEUR : 06 01 2027  vacances"], None, "50,00"),
    ("10/01", ["VIREMENT POUR", "M EXEMPLE CLAIRE  COMPTE FR00 0000 0000 0000 0000 0000 000  DATE DE VALEUR 10 01 2027", "PHARMACIE"], "30,00", None),
]


def cents(value):
    return int(value.replace(" ", "").replace(",", "")) if value else 0


def euro(c):
    s = f"{c // 100:,}".replace(",", " ")
    return f"{s},{c % 100:02d}"


def logo(c):
    c.setFillColor(LIGHT)
    c.setFont("SansB", 17)
    c.drawString(52, H - 60, "LA BANQUE")
    c.drawString(52, H - 79, "POSTALE")


def small_header(c, page):
    logo(c)
    c.setFillColor(BLUE)
    c.setFont("Sans", 7.5)
    c.drawRightString(X_CREDIT, H - 110, "Relevé n° 1 | 28/01/2027")
    c.drawRightString(X_CREDIT, H - 120, HOLDER)


def footer(c, page):
    c.setFillColor(BLUE)
    c.setFont("Sans", 6.5)
    c.drawString(52, 60, "Banque fictive pour tests - document sans valeur. Capital social 0 €. 1 rue de l'Exemple 00000 Ville-Test.")
    c.setFont("SansB", 9)
    c.drawRightString(X_CREDIT, 35, f"Page {page}/3")


def table_header(c, y):
    c.setFillColor(BLUE)
    c.setFont("SansB", 7.5)
    c.drawString(X_DATE, y, "Date")
    c.drawString(X_OPS, y, "Opérations")
    c.drawRightString(X_DEBIT, y, "Débit (€)")
    c.drawRightString(X_CREDIT, y, "Crédit (€)")
    c.setStrokeColor(BLUE)
    c.line(X_DATE, y - 4, X_CREDIT, y - 4)
    return y - 16


def operations(c, y, ops):
    for date, lines, debit, credit in ops:
        c.setFillColor(BLUE)
        c.setFont("Sans", 8.5)
        c.drawString(X_DATE, y, date)
        c.drawString(X_OPS, y, lines[0])
        if debit:
            c.drawRightString(X_DEBIT, y, debit)
        if credit:
            c.drawRightString(X_CREDIT, y, credit)
        c.setFont("Sans", 6.5)
        for extra in lines[1:]:
            y -= 9
            c.drawString(X_OPS, y, extra)
        c.setStrokeColor(GREY)
        c.setLineWidth(0.4)
        c.line(X_OPS, y - 4, X_DEBIT - 80, y - 4)
        c.line(X_DEBIT - 60, y - 4, X_DEBIT, y - 4)
        c.line(X_CREDIT - 60, y - 4, X_CREDIT, y - 4)
        y -= 17
    return y


def totals(c, y, ops, old_cents, end_label):
    deb = sum(cents(o[2]) for o in ops)
    cre = sum(cents(o[3]) for o in ops)
    c.setFillColor(BLUE)
    c.setFont("SansB", 8.5)
    c.drawRightString(X_DEBIT - 80, y, "Total des opérations")
    c.drawRightString(X_DEBIT, y, euro(deb))
    c.drawRightString(X_CREDIT, y, euro(cre))
    y -= 22
    c.drawRightString(X_DEBIT - 20, y, end_label)
    c.drawRightString(X_CREDIT, y, euro(old_cents + cre - deb))
    return y - 30


def page1(c):
    logo(c)
    c.setFillColor(BLUE)
    c.setFont("SansB", 15)
    c.drawString(52, H - 118, "Relevé de vos comptes - n° 1")
    c.setFont("Sans", 8.5)
    c.drawString(52, H - 132, "> Périodicité mensuelle")
    c.drawRightString(X_CREDIT, H - 118, "Relevé édité le 28 janvier 2027")
    c.setFont("Sans", 7.5)
    for i, t in enumerate([
        "Votre identifiant : 0000000000",
        "> www.banque-fictive.example",
        "> Téléphone : 0000 (1)",
        "> Courrier : BANQUE FICTIVE 00000 VILLE-TEST CEDEX",
    ]):
        c.drawString(110, H - 160 - i * 11, t)
    c.setFont("Sans", 8.5)
    c.drawString(370, H - 215, HOLDER)
    c.drawString(370, H - 226, "1 RUE DE L'EXEMPLE")
    c.drawString(370, H - 237, "00000 VILLE-TEST")

    c.setFont("SansB", 13)
    c.drawString(60, H - 290, "Situation de vos comptes")
    c.setFont("Sans", 9)
    c.drawString(225, H - 290, "au 27 janvier 2027")
    c.setFont("SansB", 7.5)
    c.drawRightString(X_CREDIT, H - 290, "Solde")
    c.setFont("SansB", 9)
    c.drawString(68, H - 306, "Compte Courant Postal n° 00 000 00X 000")
    c.drawRightString(X_CREDIT, H - 306, "+ 13,93")
    c.drawString(68, H - 322, "Livret d'Épargne Populaire n° 00 000 00X 000")
    c.drawRightString(X_CREDIT, H - 322, "+ 1 000,00")

    c.setFont("SansB", 13)
    c.drawString(60, H - 360, "Compte Courant Postal n° 00 000 00X 000")
    c.setFont("Sans", 6.5)
    c.drawString(62, H - 376, "> Découvert autorisé au 27/01/2027 : 100,00 € (à régulariser sous 30 jours).")
    c.drawString(62, H - 385, "> Frais et cotisations perçus depuis le 26/12/2026 : - 26,10 € et Avantages commerciaux et frais remboursés : + 3,00 €")

    y = table_header(c, H - 410)
    c.setFont("SansB", 9)
    c.drawRightString(X_DEBIT - 20, y, "Ancien solde au 26/12/2026")
    c.drawRightString(X_CREDIT, y, "30,00")
    y -= 18
    operations(c, y, COURANT_P1)
    footer(c, 1)


def page2(c):
    small_header(c, 2)
    c.setFillColor(BLUE)
    c.setFont("Sans", 10)
    c.drawString(52, H - 160, "Vos opérations Compte Courant Postal n° 00 000 00X 000")
    y = table_header(c, H - 185)
    y = operations(c, y, COURANT_P2)
    ops = COURANT_P1 + COURANT_P2
    totals(c, y, ops, 3000, "Nouveau solde au 27/01/2027")
    c.setFillColor(BLUE)
    c.setFont("SansB", 13)
    c.drawString(52, H - 450, "Pour votre information")
    c.setFont("Sans", 8)
    c.drawString(58, H - 468, "Avant de remettre votre chèque à l'encaissement, n'oubliez pas de le signer.")
    footer(c, 2)


def page3(c):
    small_header(c, 3)
    c.setFillColor(BLUE)
    c.setFont("SansB", 13)
    c.drawString(60, H - 160, "Comptes d'Épargne")
    y = table_header(c, H - 180)
    c.setFont("SansB", 9)
    c.drawString(68, y, "Livret d'Épargne Populaire n° 00 000 00X 000")
    y -= 24
    c.drawRightString(X_DEBIT - 20, y, "Ancien solde au 26/12/2026")
    c.drawRightString(X_CREDIT, y, "980,01")
    y -= 18
    y = operations(c, y, EPARGNE)
    totals(c, y, EPARGNE, 98001, "Nouveau solde au 27/01/2027")
    c.setFont("Sans", 6)
    c.drawString(52, 120, "Pour faire opposition en cas de perte ou de vol de vos moyens de paiement : 0000 (service fictif).")
    footer(c, 3)


def main():
    c = canvas.Canvas(OUT, pagesize=A4)
    c.setTitle("Relevé fictif La Banque Postale")
    for draw in (page1, page2, page3):
        draw(c)
        c.showPage()
    c.save()
    print(OUT)


main()
