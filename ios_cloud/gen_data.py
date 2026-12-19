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
    ('Grab Transport', 'Transport'),
    ('Central Beach', 'Shopping'),
    ('7 11 Pattaya Klang', 'Groceries'),
    ('Terminal 21 Shopping', 'Shopping'),
    ('King Power Duty Free', 'Shopping'),
    ('De Tummour', 'Restaurants'),
    ('JD CentralTH 24', 'Shopping'),
    ('Netflix', 'Subscriptions'),
    ('Cin7 Ltd', 'Transfers'),
    ('Revolut Bank UAB', 'Top-up'),
]
DESCRIPTIONS = [
    'Revolut Rate $1.00 = 35.20 THB',
    'Card: 416598******2390',
    'Transfer from Cin7 Ltd',
    'Reference: 01',
    'To: Netflix.com, NL',
    'Contactless payment',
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
        # 0..2 operations per day, denser towards the end.
        # Always at least one on today so the statement really ends today.
        n = rng.randint(1, 2) if d == today else rng.randint(
            0, 2 if d > today - timedelta(days=60) else 1)
        for _ in range(n):
            name, cat = rng.choice(MERCHANTS)
            amount = round(rng.uniform(12, 140) + (3150.0 if cat == 'Transfers' else 0), 2)
            incoming = cat in ('Top-up', 'Transfers')
            signed = amount if incoming else -amount
            balance += signed
            tx.append({
                'date': d.isoformat(),
                'dateLabel': fmt(d),
                'name': name,
                'desc': rng.choice(DESCRIPTIONS),
                'category': cat,
                'amount': signed,
                'balance': round(balance, 2),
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
        'totalBalance': round(balance, 2),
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
