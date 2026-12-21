"""Cloud-side generator: statement data always runs up to TODAY.

Writes ios_cloud/data.json. This replaces the hardcoded dates that were
patched into the Android libapp.so: the server is now the single source of truth
for both the iOS web client and (optionally) the native Android client.

Optional --date/--out let CI rebuild a fixed-day snapshot for comparison
without touching the live data.json.
"""
import argparse
import json
import os
import random
from datetime import date, timedelta

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data.json')
HISTORY_DAYS = 195
START_BALANCE = 24150.80
SEED = 20261214

MERCHANTS = [
    ('7-Eleven Pattaya Klang', 'Groceries'),
    ('7-Eleven Sukhumvit Soi 11', 'Groceries'),
    ('Central Festival Pattaya', 'Shopping'),
    ('CentralWorld Bangkok', 'Shopping'),
    ('Siam Paragon', 'Shopping'),
    ('MBK Center', 'Shopping'),
    ('Terminal 21 Asok', 'Shopping'),
    ('Terminal 21 Pattaya', 'Shopping'),
    ('ICONSIAM', 'Shopping'),
    ('EmQuartier', 'Shopping'),
    ('Central Chidlom', 'Shopping'),
    ('Central Pattaya', 'Shopping'),
    ('Jungceylon Phuket', 'Shopping'),
    ('Maya Chiang Mai', 'Shopping'),
    ('The Mall Bangkapi', 'Shopping'),
    ('King Power Duty Free', 'Shopping'),
    ('King Power Rangnam', 'Shopping'),
    ('Big C Supercenter Pattaya', 'Groceries'),
    ("Lotus's Pattaya Klang", 'Groceries'),
    ('Tops Food Hall CentralWorld', 'Groceries'),
    ('Makro Pattaya', 'Groceries'),
    ('Boots Thailand', 'Shopping'),
    ('Watsons Pattaya', 'Shopping'),
    ('Chatuchak Weekend Market', 'Shopping'),
    ('Jim Thompson Thai Silk', 'Shopping'),
    ('Shopee Thailand', 'Shopping'),
    ('Lazada Thailand', 'Shopping'),
    ('JD CentralTH 24', 'Shopping'),
    ('Central Beach', 'Shopping'),
    ('Grab Transport', 'Transport'),
    ('GrabFood Thailand', 'Restaurants'),
    ('Foodpanda Thailand', 'Restaurants'),
    ('De Tummour', 'Restaurants'),
    ('Central Food Hall', 'Restaurants'),
    ('After You Dessert Cafe', 'Restaurants'),
]

SUBSCRIPTIONS = [
    ('Netflix', 15.49), ('YouTube Premium', 13.99), ('Google Play', 9.99),
    ('Google One', 2.99), ('Google Workspace', 12.00), ('Spotify Premium', 10.99),
    ('Apple iCloud+', 2.99), ('Disney+ Hotstar', 13.99),
    ('Amazon Prime Video', 14.99), ('Max / HBO', 15.99),
    ('ChatGPT Plus', 20.00), ('Microsoft 365', 9.99),
    ('Adobe Creative Cloud', 22.99), ('Dropbox Plus', 11.99),
    ('Zoom Pro', 15.99), ('Steam', 19.99), ('PlayStation Plus', 9.99),
    ('Xbox Game Pass', 16.99), ('LinkedIn Premium', 29.99),
    ('Notion Plus', 8.00), ('Canva Pro', 12.99),
]

TRANSFERS = [
    'Wise Transfer', 'PayPal Transfer', 'Revolut Transfer',
    'PromptPay Transfer', 'SCB EASY Online Transfer',
    'Kasikorn K Plus Transfer', 'Bangkok Bank Bualuang',
    'Remitly Transfer', 'Western Union Online', 'SWIFT Wire Transfer',
    'Payoneer Transfer', 'Skrill Transfer', 'Cin7 Ltd',
    'Agoda Booking', 'Airbnb Payout',
]

TOP_UPS = [
    'Revolut Bank UAB', 'Wise Top-up', 'SCB Easy Cash-in',
    'PromptPay Cash-in', 'Card 416598******2390',
]

SHOP_DESCS = [
    'Card: 416598******2390', 'Thai QR Payment · PromptPay',
    'Apple Pay · Contactless', 'Google Pay · Contactless',
    'Revolut Rate $1.00 = 35.20 THB', 'Mobile banking · K Plus',
    'Contactless payment', 'Reference: 01',
]
TRANSFER_DESCS = [
    'online transfer · Wise', 'online transfer · SCB EASY',
    'SWIFT · Reference: 01', 'PromptPay · Thai QR',
    'Transfer from Cin7 Ltd', 'online transfer · PayPal',
]
DESCRIPTIONS = SHOP_DESCS + TRANSFER_DESCS + [
    'Subscription · billed monthly', 'To: Netflix.com, NL',
    'Transfer from Cin7 Ltd', 'Contactless payment',
]
MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
          'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']


def fmt(d):
    return '%02d %s, %d' % (d.day, MONTHS[d.month - 1], d.year)


def build_payload(today):
    rng = random.Random(SEED)
    start = today - timedelta(days=HISTORY_DAYS)
    balance = START_BALANCE
    tx = []
    d = start
    while d <= today:
        # 0..2 operations per day, denser towards the end. Always at least
        # one on today so the statement really ends today.
        n = rng.randint(1, 2) if d == today else rng.randint(
            0, 2 if d > today - timedelta(days=60) else 1)
        for j in range(n):
            # Guarantee a real purchase on the last day of the statement:
            # the closing date must not show incoming transfers / top-ups only.
            roll = 0.30 if (d == today and j == 0) else rng.random()
            if roll < 0.56:                       # Thai shops / everyday spend
                name, cat = rng.choice(MERCHANTS)
                amount = round(rng.uniform(6, 180), 2)
                desc = rng.choice(SHOP_DESCS)
                signed = -amount
            elif roll < 0.74:                    # online subscriptions
                name, amount = rng.choice(SUBSCRIPTIONS)
                cat = 'Subscriptions'
                desc = 'Subscription · ' + name + ' · monthly'
                signed = -amount
            elif roll < 0.87:                    # online transfers (in / out)
                name = rng.choice(TRANSFERS)
                cat = 'Transfers'
                incoming = rng.random() < 0.62
                amount = round(rng.uniform(180, 3400), 2)
                signed = amount if incoming else -amount
                desc = ('Incoming ' if incoming else 'Outgoing ') + rng.choice(TRANSFER_DESCS)
            else:                                 # top-ups / cash-in
                name = rng.choice(TOP_UPS)
                cat = 'Top-up'
                amount = round(rng.uniform(40, 420), 2)
                signed = amount
                desc = 'Top-up · ' + rng.choice(['Revolut', 'Wise', 'SCB EASY', 'PromptPay'])
            balance = round(balance + signed, 2)
            tx.append({
                'date': d.isoformat(),
                'dateLabel': fmt(d),
                'name': name,
                'desc': desc,
                'category': cat,
                'amount': signed,
                'balance': balance,
                'currency': 'USD',
            })
        d += timedelta(days=1)
    tx.reverse()

    return {
        'schema': 1,
        'app': 'com.example.bank',
        'generatedOn': today.isoformat(),
        'generatedOnLabel': 'Generated on the ' + fmt(today),
        'period': {
            'from': start.isoformat(),
            'fromLabel': fmt(start),
            'to': today.isoformat(),
            'toLabel': fmt(today),
            'label': '%s to %s' % (fmt(start), fmt(today)),
        },
        'currentMonth': '%s %d' % (MONTHS[today.month - 1], today.year),
        'year': today.year,
        'totalBalance': balance,
        'currency': 'USD',
        'transactions': tx,
        'count': len(tx),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--date', default=date.today().isoformat(),
                        help='statement end date as YYYY-MM-DD (default: today)')
    parser.add_argument('--out', default=OUT,
                        help='output path (default: ios_cloud/data.json)')
    args = parser.parse_args()

    today = date.fromisoformat(args.date)
    payload = build_payload(today)
    with open(args.out, 'w', encoding='utf-8') as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    print('wrote %s' % args.out)
    print('period: %s' % payload['period']['label'])
    print('today: %s, transactions: %d, balance: %.2f' %
          (today.isoformat(), len(payload['transactions']), payload['totalBalance']))


if __name__ == '__main__':
    main()
