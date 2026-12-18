<?php

namespace Database\Seeders;

use Fleetbase\FleetOps\Models\Contact;
use Fleetbase\FleetOps\Models\Place;
use Fleetbase\LaravelMysqlSpatial\Types\Point;
use Fleetbase\Models\Category;
use Fleetbase\Models\Company;
use Fleetbase\Models\User;
use Fleetbase\Pallet\Models\BinLocation;
use Fleetbase\Pallet\Models\DockAppointment;
use Fleetbase\Pallet\Models\Inventory;
use Fleetbase\Pallet\Models\PickList;
use Fleetbase\Pallet\Models\Product;
use Fleetbase\Pallet\Models\ProductKitComponent;
use Fleetbase\Pallet\Models\ProductSupplier;
use Fleetbase\Pallet\Models\PurchaseOrder;
use Fleetbase\Pallet\Models\SalesOrder;
use Fleetbase\Pallet\Models\StockTransaction;
use Fleetbase\Pallet\Models\Supplier;
use Fleetbase\Pallet\Models\Warehouse;
use Fleetbase\Pallet\Models\WarehouseDock;
use Fleetbase\Pallet\Models\WarehouseMember;
use Fleetbase\Pallet\Models\WarehouseZone;
use Fleetbase\Pallet\Support\Counts;
use Fleetbase\Pallet\Support\KitBuilds;
use Fleetbase\Pallet\Support\OrderAllocation;
use Fleetbase\Pallet\Support\Packing;
use Fleetbase\Pallet\Support\PalletSettings;
use Fleetbase\Pallet\Support\Picking;
use Fleetbase\Pallet\Support\PurchaseApprovals;
use Fleetbase\Pallet\Support\PurchaseMail;
use Fleetbase\Pallet\Support\Purchasing;
use Fleetbase\Pallet\Support\Receiving;
use Fleetbase\Pallet\Support\SalesReturns;
use Fleetbase\Pallet\Support\Selling;
use Fleetbase\Pallet\Support\Shipping;
use Fleetbase\Pallet\Support\StockAdjustments;
use Fleetbase\Pallet\Support\Suppliers;
use Fleetbase\Pallet\Support\Transfers;
use Fleetbase\Pallet\Support\Warehouses;
use Fleetbase\Pallet\Support\Waves;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Schema;

/**
 * Demo data for Pallet: a café supplier with two warehouses in Singapore. Everything goes through
 * Pallet's own services with the clock set back, so stock, holds and the ledger agree.
 *
 * It only runs while the organization has no warehouses or products, and is all or nothing.
 * PALLET_DEMO_DRY=1 does everything and then takes it back.
 */
class PalletDemoSeeder extends Seeder
{
    private Carbon $today;
    private array $products  = [];
    private array $suppliers = [];
    private array $customers = [];
    private array $staff     = [];
    private Warehouse $west;
    private Warehouse $east;

    public function run(): void
    {
        $company = Company::where('name', getenv('SHOWCASE_ORG_NAME') ?: 'Fleetbase Pte Ltd')->firstOrFail();
        $admin   = User::where('type', 'admin')->whereHas('companyUsers', fn ($query) => $query->where('company_uuid', $company->uuid))->orderBy('id')->firstOrFail();
        session(['company' => $company->uuid, 'user' => $admin->uuid]);
        if (Warehouse::where('company_uuid', $company->uuid)->exists() || Product::where('company_uuid', $company->uuid)->exists()) {
            throw new \RuntimeException('This organization already has Pallet data, so nothing was added.');
        }

        // db:seed runs unguarded, and then models write columns some tables do not have
        Model::reguard();
        Mail::fake();
        Notification::fake();
        Queue::fake();
        config(['broadcasting.default' => 'null']);
        $this->today = Carbon::now('Asia/Singapore')->startOfDay();

        DB::beginTransaction();
        try {
            foreach (['setUp', 'catalogue', 'buying', 'selling', 'warehouseWork', 'check'] as $step) {
                $this->command?->info("-- {$step}");
                $this->{$step}();
            }
            getenv('PALLET_DEMO_DRY') ? DB::rollBack() : DB::commit();
        } catch (\Throwable $error) {
            DB::rollBack();
            throw $error;
        } finally {
            Carbon::setTestNow();
        }
        $this->command?->info(getenv('PALLET_DEMO_DRY') ? 'Dry run: everything worked and was taken back.' : 'Pallet demo data added.');
    }

    /** Set the clock: days ago, and the time of day in Singapore. */
    private function at(int $daysAgo, string $time = '09:00'): void
    {
        Carbon::setTestNow($this->today->copy()->subDays($daysAgo)->setTimeFromTimeString($time)->utc());
    }

    private function day(int $fromToday): string
    {
        return $this->today->copy()->addDays($fromToday)->format('Y-m-d');
    }

    /* ── Warehouses, people, suppliers ─────────────────────────────────── */

    private function setUp(): void
    {
        $this->at(60);
        PalletSettings::save([
            'general' => ['own_currency' => 'SGD', 'timezone' => 'Asia/Singapore'],
            'sales'   => ['price_lists' => [['name' => 'Wholesale', 'discount' => 12]]],
        ]);
        $this->staff     = User::whereIn('email', ['amara.chen@demo.fleetbase.io', 'priya.nair@demo.fleetbase.io', 'kenji.tan@demo.fleetbase.io', 'rahul.menon@demo.fleetbase.io', 'grace.wong@demo.fleetbase.io', 'siti.rahmah@demo.fleetbase.io'])
            ->whereHas('companyUsers', fn ($query) => $query->where('company_uuid', session('company')))->where('type', 'user')->orderBy('name')->pluck('uuid')->all();
        $this->customers = Contact::where('company_uuid', session('company'))->where('type', 'customer')->whereIn('name', ['Ava Chen', 'Ben Ortiz', 'Mia Brooks', 'Noah Patel', 'Emma Johnson', 'Liam Garcia', 'Olivia Smith', 'Lucas Brown', 'Sophia Davis', 'Ethan Wilson'])->get()->keyBy('name')->all();

        $this->west = $this->warehouse('Jurong Distribution Centre', 'JUR', 'distribution', '12 Jalan Buroh', '619305', 1.3136, 103.7140, 8200, true);
        $this->east = $this->warehouse('Changi Fulfilment Hub', 'CHG', 'fulfillment', '9 Airline Road', '819827', 1.3721, 103.9890, 3400, false);

        foreach ([
            ['beans', 'Archipelago Coffee Roasters', 'ACR', 'manufacturer', 'Dewi Hartono', '21 Tuas South Avenue 3', '637368', 10, 'Net 30'],
            ['dairy', 'Northfield Dairy & Plant Milk', 'NFD', 'distributor', 'Oliver Grant', '5 Fishery Port Road', '619742', 4, 'Net 14'],
            ['paper', 'Greenleaf Packaging', 'GLP', 'manufacturer', 'Lim Siew Hoon', '38 Woodlands Terrace', '738460', 14, 'Net 30'],
            ['gear', 'Crema Equipment Supply', 'CES', 'wholesaler', 'Marco Bellini', '61 Ubi Avenue 2', '408898', 21, '50% deposit'],
        ] as [$key, $name, $code, $type, $person, $street, $postcode, $lead, $terms]) {
            $mail                  = strtolower($code) . '@suppliers.example.com';
            $this->suppliers[$key] = Suppliers::save(null, [
                'name'     => $name, 'code' => $code, 'type' => $type, 'email' => $mail, 'country' => 'SG', 'status' => 'active',
                'terms'    => ['currency' => 'SGD', 'payment_terms' => $terms, 'lead_time_days' => $lead, 'tax' => 'GST 9%', 'ship_via' => 'Supplier truck'],
                'contacts' => [['name' => $person, 'role' => 'Orders', 'email' => $mail, 'gets_pos' => true]],
                'address'  => ['street1' => $street, 'city' => 'Singapore', 'postal_code' => $postcode, 'country' => 'SG'],
            ]);
        }
    }

    private function warehouse(string $name, string $code, string $type, string $street, string $postcode, float $lat, float $lng, int $area, bool $isDefault): Warehouse
    {
        $place     = Place::create(['company_uuid' => session('company'), 'type' => 'pallet-warehouse', 'name' => $name, 'street1' => $street, 'city' => 'Singapore', 'postal_code' => $postcode, 'country' => 'SG', 'location' => new Point($lat, $lng)]);
        $hours     = collect(Warehouses::DAYS)->mapWithKeys(fn ($day) => [$day => $day === 'sunday' ? ['open' => false] : ['open' => true, 'from' => '08:00', 'to' => '20:00', 'receive_from' => '08:00', 'receive_to' => '17:00']])->all();
        $warehouse = Warehouse::create([
            'company_uuid' => session('company'), 'created_by_uuid' => session('user'), 'place_uuid' => $place->uuid, 'name' => $name, 'code' => $code, 'type' => $type, 'status' => 'active', 'floor_area_sqm' => $area,
            'timezone'     => 'Asia/Singapore', 'operating_hours' => $hours, 'manager_uuid' => $this->staff[$isDefault ? 0 : 1] ?? session('user'), 'email' => strtolower($code) . '@warehouses.example.com',
        ]);
        $zones = [];
        foreach ([...Warehouses::STARTS['full'], ['COLD', 'Chilled', 'pick']] as [$short, $label, $kind]) {
            $zones[$short] = WarehouseZone::create(['company_uuid' => session('company'), 'warehouse_uuid' => $warehouse->uuid, 'name' => $label, 'code' => $short, 'type' => $kind, 'status' => 'active'] + ($short === 'COLD' ? ['temperature_controlled' => true, 'temperature_range' => ['min' => 2, 'max' => 5, 'unit' => 'C']] : []));
        }
        $bin = fn (string $zone, string $number, string $kind, int $capacity, array $more = []) => BinLocation::create($more + [
            'company_uuid' => session('company'), 'warehouse_uuid' => $warehouse->uuid, 'zone_uuid' => $zones[$zone]->uuid, 'bin_number' => $number, 'barcode' => "{$code}-{$number}",
            'type'         => $kind, 'status' => 'active', 'capacity' => $capacity, 'is_pickable' => in_array($kind, ['pick', 'bulk']), 'priority' => 5,
        ]);
        foreach ([['PICK', ['A', 'B'], 6, 'pick', 600], ['BULK', ['C'], 4, 'bulk', 2400], ['COLD', ['K'], 4, 'pick', 600]] as [$zone, $aisles, $racks, $kind, $capacity]) {
            foreach ($aisles as $aisle) {
                for ($rack = 1; $rack <= $racks; $rack++) {
                    foreach ([1, 2] as $level) {
                        $parts = ['aisle_code' => $aisle, 'rack_code' => sprintf('%02d', $rack), 'level_code' => sprintf('%02d', $level)];
                        $bin($zone, implode('-', $parts), $kind, $capacity, $parts);
                    }
                }
            }
        }
        $fixed = [];
        foreach ([['receiving', 'RCV', 'RCV-01'], ['staging', 'STG', 'STG-01'], ['quarantine', 'QRN', 'QRN-01'], ['returns', 'RTN', 'RTN-01']] as [$kind, $zone, $number]) {
            $fixed[$kind] = $bin($zone, $number, $kind, 2000)->uuid;
        }
        Warehouses::saveSettings($warehouse, 'rules', ['defaults' => $fixed + ['damaged' => $fixed['quarantine']]]);
        foreach ([['D1', 'inbound'], ['D2', 'inbound'], ['D3', 'outbound']] as [$number, $direction]) {
            WarehouseDock::create(['company_uuid' => session('company'), 'created_by_uuid' => session('user'), 'warehouse_uuid' => $warehouse->uuid, 'dock_number' => $number, 'direction' => $direction, 'capacity' => '12', 'status' => 'available', 'type' => 'standard']);
        }
        foreach (array_slice(['manager', 'supervisor', 'receiver', 'picker', 'counter'], 0, count($this->staff)) as $at => $role) {
            WarehouseMember::create(['company_uuid' => session('company'), 'warehouse_uuid' => $warehouse->uuid, 'user_uuid' => $this->staff[$at], 'role' => $role, 'shift' => 'Day']);
        }
        $isDefault && Warehouses::makeDefault($warehouse);

        return $warehouse->fresh();
    }

    /* ── Products ──────────────────────────────────────────────────────── */

    private function catalogue(): void
    {
        $this->at(58);
        $lot        = ['is_lot_tracked' => true, 'is_perishable' => true];
        $categories = [];
        // key, name, category, supplier, cost, price, kilos, reorder at, reorder, more. Money is in cents.
        foreach ([
            ['espresso', 'House Espresso Beans 1 kg', 'Coffee', 'beans', 1650, 2900, 1.02, 120, 300, $lot + ['shelf_life_days' => 365]],
            ['sumatra', 'Sumatra Single Origin 1 kg', 'Coffee', 'beans', 2100, 3800, 1.02, 60, 150, $lot + ['shelf_life_days' => 365]],
            ['decaf', 'Swiss Water Decaf 1 kg', 'Coffee', 'beans', 2250, 3950, 1.02, 60, 120, $lot + ['shelf_life_days' => 365]],
            ['oat', 'Barista Oat Milk 1 L', 'Milk', 'dairy', 285, 520, 1.05, 400, 960, $lot + ['shelf_life_days' => 270]],
            ['almond', 'Barista Almond Milk 1 L', 'Milk', 'dairy', 310, 560, 1.05, 200, 480, $lot + ['shelf_life_days' => 270]],
            ['cream', 'Whipping Cream 1 L (chilled)', 'Milk', 'dairy', 640, 1090, 1.03, 80, 160, $lot + ['shelf_life_days' => 75, 'min_ship_days' => 10]],
            ['vanilla', 'Vanilla Syrup 750 ml', 'Syrups', 'beans', 890, 1650, 1.2, 60, 144, $lot + ['shelf_life_days' => 540]],
            ['caramel', 'Salted Caramel Syrup 750 ml', 'Syrups', 'beans', 920, 1690, 1.2, 60, 144, $lot + ['shelf_life_days' => 540]],
            ['cup8', 'Paper Cup 8 oz, sleeve of 50', 'Packaging', 'paper', 340, 690, 0.45, 300, 800, []],
            ['cup12', 'Paper Cup 12 oz, sleeve of 50', 'Packaging', 'paper', 395, 780, 0.55, 300, 800, []],
            ['lid', 'Sugarcane Lid, sleeve of 50', 'Packaging', 'paper', 210, 430, 0.2, 400, 1000, []],
            ['carrier', 'Four-Cup Carrier, pack of 25', 'Packaging', 'paper', 520, 980, 0.8, 80, 200, []],
            ['napkin', 'Recycled Napkins, pack of 500', 'Packaging', 'paper', 275, 590, 0.6, 150, 400, []],
            ['grinder', 'Flat Burr Grinder 64 mm', 'Equipment', 'gear', 62000, 99000, 11.5, 3, 6, ['is_serialized' => true]],
            ['tamper', 'Tamper 58 mm', 'Equipment', 'gear', 2400, 4900, 0.5, 20, 40, []],
            ['jug', 'Milk Jug 600 ml', 'Equipment', 'gear', 1500, 3200, 0.35, 20, 60, []],
            ['scale', 'Brew Scale with Timer', 'Equipment', 'gear', 3800, 7500, 0.6, 15, 30, []],
            ['descaler', 'Machine Descaler 1 L', 'Cleaning', 'gear', 780, 1650, 1.1, 40, 96, ['requires_quality_check' => true]],
            ['kit', 'Barista Starter Kit', 'Equipment', null, 7700, 14500, 1.5, 5, 10, ['is_kit' => true]],
        ] as $at => [$key, $name, $category, $supplier, $cost, $price, $kilos, $point, $again, $more]) {
            $categories[$category] ??= Category::create(['company_uuid' => session('company'), 'created_by_uuid' => session('user'), 'name' => $category, 'for' => 'pallet_product'])->uuid;
            $this->products[$key] = $product = Product::create($more + [
                'company_uuid' => session('company'), 'created_by_uuid' => session('user'), 'category_uuid' => $categories[$category], 'supplier_uuid' => $supplier ? $this->suppliers[$supplier]->uuid : null,
                'name'         => $name, 'sku' => strtoupper(substr($category, 0, 3)) . sprintf('-%04d', $at + 1), 'barcode' => '888' . sprintf('%010d', 4200000 + $at), 'currency' => 'SGD',
                'unit_cost'    => $cost, 'unit_price' => $price, 'weight' => $kilos, 'weight_unit' => 'kg', 'uom' => 'each', 'status' => 'active', 'reorder_point' => $point, 'reorder_quantity' => $again,
            ]);
            $supplier && ProductSupplier::create(['company_uuid' => session('company'), 'created_by_uuid' => session('user'), 'product_uuid' => $product->uuid, 'supplier_uuid' => $this->suppliers[$supplier]->uuid, 'supplier_sku' => $this->suppliers[$supplier]->internal_id . '-' . (1000 + $at), 'unit_cost' => $cost, 'currency' => 'SGD', 'is_preferred' => true, 'lead_time_days' => data_get($this->suppliers[$supplier]->meta, 'terms.lead_time_days')]);
        }
        foreach (['tamper', 'jug', 'scale'] as $at => $part) {
            ProductKitComponent::create(['company_uuid' => session('company'), 'kit_product_uuid' => $this->products['kit']->uuid, 'component_product_uuid' => $this->products[$part]->uuid, 'quantity' => 1, 'sort_order' => $at]);
        }
    }

    /* ── Buying ────────────────────────────────────────────────────────── */

    private function buying(): void
    {
        $W = fn () => $this->west;
        $E = fn () => $this->east;

        // all in, put away on the shelves
        $this->receive($this->buy('beans', $W(), ['espresso' => 420, 'sumatra' => 140, 'vanilla' => 180, 'caramel' => 160], 55, 45, 'ACR-88120'), 44, [
            'espresso' => ['location' => 'A-01-01', 'lots' => [['ESP-2610A', 200, 210], ['ESP-2610B', 220, 260]]], 'sumatra' => ['location' => 'A-01-02', 'lots' => [['SUM-2609', 140, 230]]],
            'vanilla'  => ['location' => 'A-02-01', 'lots' => [['VAN-114', 180, 400]]], 'caramel' => ['location' => 'A-02-02', 'lots' => [['CAR-092', 160, 380]]],
        ]);
        $this->receive($this->buy('paper', $W(), ['cup8' => 900, 'cup12' => 900, 'lid' => 1200, 'carrier' => 240, 'napkin' => 420], 54, 40, 'GLP-3307'), 40, [
            'cup8' => ['location' => 'C-01-01'], 'cup12' => ['location' => 'C-01-02'], 'lid' => ['location' => 'C-02-01'], 'carrier' => ['location' => 'A-03-01'], 'napkin' => ['location' => 'A-03-02'],
        ]);
        $this->receive($this->buy('dairy', $W(), ['oat' => 1100, 'almond' => 420, 'cream' => 200], 38, 34, 'NFD-70551'), 34, [
            'oat'   => ['location' => 'C-03-01', 'lots' => [['OAT-331', 500, 45], ['OAT-338', 600, 170]]], 'almond' => ['location' => 'A-04-01', 'lots' => [['ALM-207', 420, 190]]],
            'cream' => ['location' => 'K-01-01', 'lots' => [['CRM-1118', 90, 12], ['CRM-1125', 110, 34]]],
        ]);
        $this->receive($this->buy('gear', $W(), ['grinder' => 6, 'tamper' => 60, 'jug' => 80, 'scale' => 40], 52, 32, 'CES-1904'), 31, [
            'grinder' => ['location' => 'B-01-01', 'serials' => array_map(fn ($at) => "FB64-240{$at}", range(11, 16))], 'tamper' => ['location' => 'B-01-02'], 'jug' => ['location' => 'B-02-01'], 'scale' => ['location' => 'B-02-02'],
        ]);
        $this->receive($this->buy('beans', $E(), ['espresso' => 150, 'vanilla' => 60], 30, 21, 'ACR-88416'), 21, [
            'espresso' => ['location' => 'A-01-01', 'lots' => [['ESP-2611A', 150, 290]]], 'vanilla' => ['location' => 'A-01-02', 'lots' => [['VAN-121', 60, 430]]],
        ]);
        $this->receive($this->buy('paper', $E(), ['cup8' => 400, 'lid' => 500], 29, 16, 'GLP-3391'), 15, ['cup8' => ['location' => 'A-02-01'], 'lid' => ['location' => 'A-02-02']]);

        // checked on arrival, so it waits in quarantine
        $this->receive($this->buy('gear', $W(), ['descaler' => 96], 20, 6, 'CES-1977'), 6, ['descaler' => ['location' => 'QRN-01']]);
        // part came, the rest is still on its way
        $this->receive($this->buy('dairy', $W(), ['oat' => 960, 'almond' => 240], 9, 3, 'NFD-70918'), 3, ['oat' => ['location' => 'C-03-02', 'lots' => [['OAT-352', 480, 240]]]]);
        // late, and one that is confirmed for next week
        $this->buy('beans', $W(), ['decaf' => 120], 18, 4, 'ACR-88590');
        $this->buy('paper', $W(), ['cup12' => 800, 'napkin' => 400], 5, -6, 'GLP-3460');
        // sent today, waiting for approval, and a draft
        $this->buy('dairy', $E(), ['oat' => 240], 1, -4);
        $this->at(0, '09:20');
        PurchaseApprovals::submit($this->draft('gear', $W(), ['grinder' => 6, 'scale' => 30], 18), ['message' => 'Grinders for the January café openings.']);
        $this->draft('beans', $E(), ['sumatra' => 60, 'caramel' => 48], 12);
    }

    private function draft(string $supplier, Warehouse $warehouse, array $lines, int $expected): PurchaseOrder
    {
        return Purchasing::save(null, [
            'supplier_uuid' => $this->suppliers[$supplier]->uuid, 'warehouse_uuid' => $warehouse->uuid, 'currency' => 'SGD', 'order_date' => now()->toDateTimeString(), 'expected_at' => $this->day($expected),
            'payment_terms' => data_get($this->suppliers[$supplier]->meta, 'terms.payment_terms'), 'contact' => data_get($this->suppliers[$supplier]->meta, 'contacts.0'),
            'lines'         => collect($lines)->map(fn ($units, $key) => ['product_uuid' => $this->products[$key]->uuid, 'quantity' => $units, 'unit_cost' => (float) $this->products[$key]->unit_cost, 'tax_name' => 'GST 9%', 'tax_rate' => 9])->values()->all(),
        ]);
    }

    /** An order that went to its supplier, and was confirmed when they gave a reference. */
    private function buy(string $supplier, Warehouse $warehouse, array $lines, int $daysAgo, int $dueDaysAgo, ?string $reference = null): PurchaseOrder
    {
        $this->at($daysAgo, '10:15');
        $order = PurchaseApprovals::submit($this->draft($supplier, $warehouse, $lines, -$dueDaysAgo));
        $this->at($daysAgo, '11:40');
        for ($step = 0; $step < 5 && $order->status === 'awaiting_approval'; $step++) {
            $order = PurchaseApprovals::approve($order, 'Approved.');
        }
        $this->at($daysAgo, '11:55');
        $order = PurchaseMail::markSent($order);
        if ($reference) {
            $this->at(max(0, $daysAgo - 1), '15:10');
            $order = PurchaseMail::confirm($order, ['reference' => $reference, 'expected_at' => $this->day(-$dueDaysAgo)]);
        }

        return $order;
    }

    private function receive(PurchaseOrder $order, int $daysAgo, array $came): void
    {
        $this->at($daysAgo, '10:30');
        $order = $order->fresh('items');
        $lines = [];
        foreach ($came as $key => $how) {
            $item  = $order->items->firstWhere('product_uuid', $this->products[$key]->uuid);
            $lots  = collect($how['lots'] ?? [])->map(fn ($lot) => ['lot' => $lot[0], 'quantity' => $lot[1], 'expires' => $this->day($lot[2])])->all();
            $lines[] = array_filter([
                'item'     => $item->uuid, 'quantity' => $lots ? array_sum(array_column($lots, 'quantity')) : (int) $item->quantity, 'lots' => $lots, 'serials' => $how['serials'] ?? null,
                'location' => $this->bin($order->warehouse_uuid, $how['location']),
            ]);
        }
        Receiving::post($order, ['lines' => $lines, 'delivery_note' => 'DN-' . substr((string) $order->supplier_reference, -5), 'arrived_at' => now()->toDateTimeString()]);
    }

    private function bin(string $warehouse, string $number): string
    {
        return BinLocation::where('warehouse_uuid', $warehouse)->where('bin_number', $number)->firstOrFail()->uuid;
    }

    /* ── Selling ───────────────────────────────────────────────────────── */

    private function selling(): void
    {
        $west = $this->west;
        $east = $this->east;

        // finished, over the last month
        $first = $this->ship($this->sell('Ava Chen', $west, ['espresso' => 24, 'oat' => 60, 'cup8' => 20], 28), 27, 'delivered');
        $this->ship($this->sell('Ben Ortiz', $west, ['cup12' => 40, 'lid' => 60, 'napkin' => 12], 25), 24, 'delivered');
        $this->ship($this->sell('Mia Brooks', $west, ['sumatra' => 12, 'vanilla' => 10, 'caramel' => 10], 22), 21, 'delivered');
        $second = $this->ship($this->sell('Noah Patel', $west, ['tamper' => 4, 'jug' => 8, 'scale' => 3], 18), 17, 'delivered');
        $this->ship($this->sell('Emma Johnson', $east, ['espresso' => 18, 'cup8' => 30, 'lid' => 30], 12), 11, 'delivered');
        $this->ship($this->sell('Liam Garcia', $west, ['oat' => 120, 'almond' => 36], 9), 8, 'delivered');
        $this->ship($this->sell('Olivia Smith', $west, ['espresso' => 36, 'carrier' => 10, 'cup12' => 30], 2), 1, 'shipped');

        // back from two customers: one credited, one waiting to be looked at
        $this->comesBack($first, 'cup8', 4, 14, true);
        $this->comesBack($second, 'jug', 2, 2, false);

        // a wave out on the floor this morning
        $this->sell('Lucas Brown', $west, ['espresso' => 12, 'vanilla' => 6], 1);
        $this->sell('Sophia Davis', $west, ['cup8' => 25, 'lid' => 40, 'napkin' => 8], 1, ['priority' => 'high']);
        $this->sell('Ethan Wilson', $west, ['caramel' => 8, 'almond' => 24], 1);
        $this->at(0, '07:30');
        Waves::release(Waves::create(['warehouse_uuid' => $west->uuid, 'name' => 'Morning wave', 'grouping' => 'zone']));

        // one at every other stage
        $packed = $this->sell('Ava Chen', $west, ['sumatra' => 8, 'cup12' => 20], 1);
        $this->pick($packed, 0, '07:50');
        $this->pack($packed, 0, '08:20');
        $this->pick($this->sell('Mia Brooks', $west, ['oat' => 48, 'carrier' => 6], 1), 0, '08:05');
        $started = $this->sell('Noah Patel', $west, ['scale' => 2, 'napkin' => 10], 0, [], '08:10');
        $this->at(0, '08:30');
        Picking::start(PickList::where('uuid', Picking::make([$started->uuid])['lists'][0]['uuid'])->firstOrFail());
        OrderAllocation::allocate($this->sell('Ben Ortiz', $west, ['espresso' => 30, 'oat' => 72], 0, ['price_list' => 'Wholesale'], '08:40'));
        $this->sell('Emma Johnson', $east, ['espresso' => 10, 'vanilla' => 6], 0, [], '08:50');
        // wants more than there is
        OrderAllocation::allocate($this->sell('Liam Garcia', $west, ['decaf' => 24, 'cream' => 12], 0, ['short_rule' => 'backorder'], '09:00'));
        Selling::hold($this->sell('Olivia Smith', $west, ['grinder' => 2], 0, [], '09:05'), 'Waiting for the deposit on the grinders.');
        $this->sell('Lucas Brown', $west, ['kit' => 3, 'caramel' => 6], 0, ['draft' => true], '09:10');
    }

    private function sell(string $customer, Warehouse $warehouse, array $lines, int $daysAgo, array $more = [], string $time = '13:20'): SalesOrder
    {
        static $streets = ['Ava Chen' => ['28 Tiong Bahru Road', '168732', 1.2850, 103.8320], 'Ben Ortiz' => ['110 Amoy Street', '069930', 1.2806, 103.8468], 'Mia Brooks' => ['50 Joo Chiat Place', '427770', 1.3128, 103.9010], 'Noah Patel' => ['7 Holland Avenue', '271007', 1.3110, 103.7960], 'Emma Johnson' => ['83 Marine Parade Central', '440083', 1.3020, 103.9060],
            'Liam Garcia' => ['350 Orchard Road', '238868', 1.3043, 103.8328], 'Olivia Smith' => ['2 Bayfront Avenue', '018972', 1.2834, 103.8600], 'Lucas Brown' => ['1 Fusionopolis Way', '138632', 1.2990, 103.7870], 'Sophia Davis' => ['930 Yishun Avenue 2', '769098', 1.4295, 103.8360], 'Ethan Wilson' => ['10 Tampines Central 1', '529536', 1.3540, 103.9450]];
        [$street, $postcode, $lat, $lng] = $streets[$customer];
        $this->at($daysAgo, $time);
        $who   = $this->customers[$customer];
        $order = Selling::save(null, $more + [
            'customer_uuid'   => $who->uuid, 'warehouse_uuid' => $warehouse->uuid, 'ship_by' => $this->day(2 - $daysAgo), 'customer_po' => 'PO ' . (4100 + SalesOrder::where('company_uuid', session('company'))->count()),
            'delivery_method' => 'carrier', 'contact' => ['name' => $customer, 'email' => $who->email, 'phone' => $who->phone],
            'ship_to'         => ['name' => $customer, 'line' => $street, 'city' => 'Singapore', 'postcode' => $postcode, 'country' => 'SG', 'lat' => $lat, 'lng' => $lng],
            'lines'           => collect($lines)->map(fn ($units, $key) => ['product_uuid' => $this->products[$key]->uuid, 'quantity' => $units, 'unit_price' => Selling::price($this->products[$key], null, $more['price_list'] ?? null), 'tax_name' => 'GST 9%', 'tax_rate' => 9])->values()->all(),
        ]);

        return empty($more['draft']) ? Selling::place($order) : $order;
    }

    private function pick(SalesOrder $order, int $daysAgo, string $time): void
    {
        $this->at($daysAgo, $time);
        foreach (Picking::make([$order->uuid])['lists'] as $made) {
            $list = PickList::where('uuid', $made['uuid'])->firstOrFail();
            Picking::start($list);
            foreach ($list->fresh()->items->sortBy('sequence_number') as $item) {
                $item->update(['located_at' => now(), 'scanned_at' => now()]);
                Picking::pick($list->fresh(), $item->uuid, (int) $item->quantity_requested);
            }
            Picking::complete($list->fresh());
        }
    }

    private function pack(SalesOrder $order, int $daysAgo, string $time): void
    {
        $this->at($daysAgo, $time);
        Packing::start($order->fresh());
        $show = Packing::show($order->fresh());
        foreach ($show['lines'] as $line) {
            Packing::set($order, $show['cartons'][0]['uuid'], $line['key'], $line['picked']);
        }
        $carton = Packing::show($order->fresh())['cartons'][0];
        Packing::edit($order, $carton['uuid'], ['weight' => $carton['expected'], 'status' => 'closed']);
        Packing::finish($order);
    }

    private function ship(SalesOrder $order, int $daysAgo, string $until): SalesOrder
    {
        $this->pick($order, $daysAgo, '08:30');
        $this->pack($order, $daysAgo, '10:00');
        $this->at($daysAgo, '14:00');
        $shipment = Shipping::ship($order->fresh(), ['method' => 'carrier', 'carrier' => 'Fastline Logistics', 'service' => 'Next day', 'price' => 1200, 'tracking_number' => 'FL' . (77310 + $daysAgo * 13), 'expected_at' => $this->day(1 - $daysAgo)]);
        if ($shipment->status !== 'shipped') {
            throw new \RuntimeException("{$order->order_number} did not ship: " . json_encode($shipment->problem));
        }
        if ($until === 'delivered') {
            $this->at($daysAgo - 1, '11:30');
            Shipping::delivered($shipment);
        }

        return $order->fresh();
    }

    private function comesBack(SalesOrder $order, string $key, int $units, int $daysAgo, bool $isCredited): void
    {
        $this->at($daysAgo, '09:30');
        $line   = collect(SalesReturns::form($order)['lines'])->firstWhere('product.uuid', $this->products[$key]->uuid);
        $return = SalesReturns::create($order, ['lines' => [['item_uuid' => $line['item_uuid'], 'lot' => $line['lot'], 'quantity' => $units, 'reason' => $isCredited ? 'not_needed' : 'faulty', 'condition' => $isCredited ? 'unopened' : 'opened']]]);
        $this->at($daysAgo - 1, '15:00');
        $mine   = $return->lines->first();
        $return = SalesReturns::receive($return, ['lines' => [$mine->uuid => $units]]);
        if ($isCredited) {
            $this->at($daysAgo - 1, '16:10');
            $return = SalesReturns::inspect($return, ['lines' => [$mine->uuid => [['quantity' => $units, 'grade' => 'A', 'disposition' => 'restock', 'location_uuid' => $this->bin($return->warehouse_uuid, 'A-05-01')]]]], true);
            SalesReturns::credit($return, ['settle_as' => 'credit_note']);
        }
    }

    /* ── Work inside the warehouses ────────────────────────────────────── */

    private function warehouseWork(): void
    {
        $line = fn (string $key, int $units) => ['product_uuid' => $this->products[$key]->uuid, 'quantity' => $units];
        $send = fn (array $lines, string $why) => Transfers::save(null, ['from' => $this->west, 'to' => $this->east, 'type' => 'replenishment', 'needed_by_at' => now()->addDays(3), 'notes' => $why, 'lines' => $lines]);
        $go   = function ($transfer) {
            $transfer = Transfers::submit($transfer);

            return Transfers::ship($transfer->status === 'pending' ? Transfers::approve($transfer) : $transfer, ['carrier' => 'Own van']);
        };

        $this->at(13, '09:00');
        $done = $go($send([$line('napkin', 60), $line('carrier', 30)], 'Top up Changi before the weekend.'));
        $this->at(12, '11:00');
        $bins = ['A-03-01', 'A-03-02'];
        Transfers::receive($done, ['lines' => $done->items->values()->map(fn ($item, $at) => ['uuid' => $item->uuid, 'received' => (int) $item->quantity, 'to' => $this->bin($this->east->uuid, $bins[$at])])->all(), 'condition' => 'good']);
        $this->at(1, '16:00');
        $go($send([$line('almond', 72)], 'Almond milk for Changi.'));
        $this->at(0, '09:15');
        $send([$line('tamper', 10), $line('jug', 12)], 'Display stock for the Changi showroom.');

        $this->at(10, '10:00');
        KitBuilds::quick('assemble', $this->products['kit'], 8, $this->west->uuid);

        $adjust = function (string $key, string $type, int $units, string $code, string $note) {
            $row = Inventory::where('product_uuid', $this->products[$key]->uuid)->where('warehouse_uuid', $this->west->uuid)->where('status', 'active')->orderByDesc('available_quantity')->firstOrFail();

            return StockAdjustments::make(['inventory_uuid' => $row->uuid, 'product_uuid' => $row->product_uuid, 'warehouse_uuid' => $row->warehouse_uuid, 'reason_code' => $code, 'reason' => $code, 'note' => $note], $type, $units, $this->products[$key]);
        };
        $this->at(16, '17:00');
        $adjust('cup12', 'damage', 6, 'Damaged', 'Forklift caught the corner of the pallet.');
        $this->at(7, '12:00');
        $adjust('vanilla', 'found', 4, 'Found', 'Behind the rack at A-02.');
        // over the limit, so it waits for approval
        $this->at(0, '09:25');
        $adjust('lid', 'loss', 80, 'Lost', 'Two cartons not at their location.');

        // counts at Changi: one posted with a difference, one under way, one planned
        $count = fn (array $bins, array $with = []) => Counts::plan($this->east, ['kind' => 'locations', 'locations' => array_map(fn ($bin) => $this->bin($this->east->uuid, $bin), $bins)], ['units' => 5], $with + ['assigned_to_uuid' => $this->staff[4] ?? null]);
        $this->at(5, '09:00');
        $posted = Counts::start($count(['A-02-01', 'A-02-02']));
        foreach ($posted->items->groupBy('bin_location_uuid') as $bin => $items) {
            $posted = Counts::record($posted, $bin, $items->filter(fn ($item) => $item->product_uuid)->map(fn ($item) => ['item' => $item->uuid, 'quantity' => (int) $item->expected_quantity - ($item->product_uuid === $this->products['cup8']->uuid ? 2 : 0)])->values()->all());
        }
        $this->at(5, '11:00');
        Counts::post($posted);
        $this->at(0, '09:30');
        $open = Counts::start($count(['A-03-01', 'A-03-02']));
        $item = $open->items->first(fn ($one) => $one->product_uuid);
        Counts::record($open, $item->bin_location_uuid, [['item' => $item->uuid, 'quantity' => (int) $item->expected_quantity]]);
        $count(['A-01-01', 'A-01-02'], ['scheduled_at' => now()->addDays(2), 'due_at' => now()->addDays(3)]);

        $dock = WarehouseDock::where('warehouse_uuid', $this->west->uuid)->orderBy('dock_number')->pluck('uuid');
        foreach ([[0, 'inbound', 'Archipelago Coffee Roasters', 1, '09:00'], [1, 'inbound', 'Northfield Dairy & Plant Milk', 1, '10:30'], [2, 'outbound', 'Fastline Logistics', 0, '16:00']] as [$at, $direction, $party, $inDays, $time]) {
            $starts = $this->today->copy()->addDays($inDays)->setTimeFromTimeString($time)->utc();
            DockAppointment::create(['company_uuid' => session('company'), 'created_by_uuid' => session('user'), 'warehouse_uuid' => $this->west->uuid, 'dock_uuid' => $dock[$at], 'direction' => $direction, 'party' => $party, 'pallets' => 4, 'starts_at' => $starts, 'ends_at' => $starts->copy()->addHour(), 'status' => 'booked']);
        }
    }

    /** Every stock row has to be what its movements add up to, and hold no more than it has. */
    private function check(): void
    {
        Carbon::setTestNow();
        $wrong = [];
        foreach (Inventory::where('company_uuid', session('company'))->get() as $row) {
            $moved = (int) StockTransaction::where('inventory_uuid', $row->uuid)->whereNotIn('transaction_type', ['reserved', 'released'])->sum('quantity');
            $held  = (int) DB::table('pallet_inventory_reservations')->where('inventory_uuid', $row->uuid)->where('status', 'active')->whereNull('deleted_at')->sum('quantity');
            if ($moved !== (int) $row->quantity || $held !== (int) $row->reserved_quantity || (int) $row->quantity < $held) {
                $wrong[] = "{$row->product?->name}: on hand {$row->quantity}, movements {$moved}, reserved {$row->reserved_quantity}, holds {$held}";
            }
        }
        foreach (['warehouses', 'bin_locations', 'products', 'inventories', 'stock_transactions', 'purchase_orders', 'receipts', 'sales_orders', 'pick_lists', 'waves', 'packages', 'shipments', 'sales_returns', 'stock_transfers', 'cycle_counts', 'stock_adjustment', 'kit_builds'] as $table) {
            Schema::hasTable("pallet_{$table}") && $this->command?->line(sprintf('   %-20s %d', $table, DB::table("pallet_{$table}")->where('company_uuid', session('company'))->count()));
        }
        if ($wrong) {
            throw new \RuntimeException("Stock does not agree with its movements:\n" . implode("\n", $wrong));
        }
    }
}
