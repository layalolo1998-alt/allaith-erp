/**
 * محرك المزامنة المستقل لمعمل الليث لتصنيع المفروشات (النسخة النهائية مع الترحيل التلقائي)
 * يربط التطبيق مباشرةً بالـ 9 جداول المنفصلة في Supabase
 * يمنع مسح البيانات أو تعارض تعديلات العمال والمدير بنفس الوقت
 */

(function () {
  const SUPABASE_URL = 'https://wcfzoxiuzuyodqbgorir.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_iY_2O1xpOGROdWaL0HleZA_ADayU_wu';

  const TABLES = {
    orders: 'laith_orders',
    inventory: 'laith_inventory',
    subItems: 'laith_sub_items',
    attendance: 'laith_attendance',
    workers: 'laith_workers',
    purchases: 'laith_purchases',
    deliveryTracker: 'laith_delivery_tracker',
    resetRequests: 'laith_reset_requests',
    settings: 'laith_settings'
  };

  const headers = () => ({
    'apikey': SUPABASE_ANON_KEY,
    'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
    'Prefer': 'resolution=merge-duplicates,return=minimal'
  });

  // جلب جدول كامل من Supabase
  async function fetchTable(tableName) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${tableName}?select=*`, {
      method: 'GET',
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
      }
    });
    if (!res.ok) throw new Error(`فشل قراءة الجدول ${tableName}: ${res.status}`);
    return await res.json();
  }

  // حفظ / تحديث سطر واحد فقط (لا يمس أي سطر آخر)
  async function upsertRow(tableName, row) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${tableName}`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(row)
    });
    if (!res.ok) throw new Error(`فشل حفظ السطر في ${tableName}: ${res.status}`);
    return true;
  }

  // حذف سطر واحد فقط بالمعرف (id)
  async function deleteRow(tableName, id, keyCol = 'id') {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${tableName}?${keyCol}=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: headers()
    });
    if (!res.ok) throw new Error(`فشل حذف السطر من ${tableName}: ${res.status}`);
    return true;
  }

  // سحب كل البيانات من الـ 9 جداول وتحديث كائن التطبيق (window.db)
  async function pullAllFromSupabase() {
    const [
      ordersRows,
      inventoryRows,
      subItemsRows,
      attendanceRows,
      workersRows,
      purchasesRows,
      trackerRows,
      resetRows,
      settingsRows
    ] = await Promise.all([
      fetchTable(TABLES.orders),
      fetchTable(TABLES.inventory),
      fetchTable(TABLES.subItems),
      fetchTable(TABLES.attendance),
      fetchTable(TABLES.workers),
      fetchTable(TABLES.purchases),
      fetchTable(TABLES.deliveryTracker),
      fetchTable(TABLES.resetRequests),
      fetchTable(TABLES.settings)
    ]);

    const reconstructed = {
      orders: ordersRows.map(r => r.data),
      inventory: inventoryRows.map(r => r.data),
      subItems: subItemsRows.map(r => r.data),
      attendance: attendanceRows.map(r => r.data),
      workers: workersRows.map(r => r.data),
      purchases: purchasesRows.map(r => r.data),
      deliveryTracker: trackerRows.map(r => r.data),
      resetRequests: resetRows.map(r => r.data),
      settings: {}
    };

    settingsRows.forEach(r => {
      reconstructed.settings[r.key] = r.data;
    });

    if (typeof window.db === 'object' && window.db !== null) {
      Object.assign(window.db, reconstructed);
    } else {
      window.db = reconstructed;
    }

    window.dispatchEvent(new CustomEvent('laith:db-synced', { detail: reconstructed }));
    return reconstructed;
  }

  // دوال الحفظ الذري لكل قسم (كل دالة تعدّل سطراً واحداً فقط)
  const LaithSync = {
    url: SUPABASE_URL,
    tables: TABLES,
    pullAll: pullAllFromSupabase,

    saveOrder: (order) => upsertRow(TABLES.orders, {
      id: String(order.id),
      data: order,
      updated_at: new Date().toISOString()
    }),
    deleteOrder: (id) => deleteRow(TABLES.orders, String(id)),

    saveInventoryItem: (item) => upsertRow(TABLES.inventory, {
      id: String(item.id),
      data: item,
      updated_at: new Date().toISOString()
    }),
    deleteInventoryItem: (id) => deleteRow(TABLES.inventory, String(id)),

    saveSubItem: (subItem) => upsertRow(TABLES.subItems, {
      id: String(subItem.id),
      data: subItem,
      updated_at: new Date().toISOString()
    }),
    deleteSubItem: (id) => deleteRow(TABLES.subItems, String(id)),

    saveAttendance: (record) => upsertRow(TABLES.attendance, {
      id: String(record.id),
      worker_id: String(record.workerId || record.worker_id || ''),
      date: String(record.date || new Date().toISOString().slice(0, 10)),
      status: String(record.status || 'pending_in'),
      data: record,
      updated_at: new Date().toISOString()
    }),
    deleteAttendance: (id) => deleteRow(TABLES.attendance, String(id)),

    saveWorker: (worker) => upsertRow(TABLES.workers, {
      id: String(worker.id),
      data: worker,
      updated_at: new Date().toISOString()
    }),
    deleteWorker: (id) => deleteRow(TABLES.workers, String(id)),

    savePurchase: (purchase) => upsertRow(TABLES.purchases, {
      id: String(purchase.id),
      data: purchase,
      updated_at: new Date().toISOString()
    }),
    deletePurchase: (id) => deleteRow(TABLES.purchases, String(id)),

    saveTrackerItem: (item) => upsertRow(TABLES.deliveryTracker, {
      id: String(item.id),
      data: item,
      updated_at: new Date().toISOString()
    }),
    deleteTrackerItem: (id) => deleteRow(TABLES.deliveryTracker, String(id)),

    saveResetRequest: (req) => upsertRow(TABLES.resetRequests, {
      id: String(req.id),
      data: req,
      updated_at: new Date().toISOString()
    }),
    deleteResetRequest: (id) => deleteRow(TABLES.resetRequests, String(id)),

    saveSetting: (key, value) => upsertRow(TABLES.settings, {
      key: String(key),
      data: value,
      updated_at: new Date().toISOString()
    }),

    // ترحيل البيانات الحالية من المتصفح (مرة واحدة فقط عند أول تشغيل)
    async migrateLocalToTables(localDb) {
      const source = localDb || window.db || {};
      const tasks = [];

      (source.orders || []).forEach(x => x && x.id && tasks.push(this.saveOrder(x)));
      (source.inventory || []).forEach(x => x && x.id && tasks.push(this.saveInventoryItem(x)));
      (source.subItems || []).forEach(x => x && x.id && tasks.push(this.saveSubItem(x)));
      (source.attendance || []).forEach(x => x && x.id && tasks.push(this.saveAttendance(x)));
      (source.workers || []).forEach(x => x && x.id && tasks.push(this.saveWorker(x)));
      (source.purchases || []).forEach(x => x && x.id && tasks.push(this.savePurchase(x)));
      (source.deliveryTracker || []).forEach(x => x && x.id && tasks.push(this.saveTrackerItem(x)));
      (source.resetRequests || []).forEach(x => x && x.id && tasks.push(this.saveResetRequest(x)));

      if (source.settings && typeof source.settings === 'object') {
        Object.entries(source.settings).forEach(([k, v]) => tasks.push(this.saveSetting(k, v)));
      }

      await Promise.all(tasks);
      return { migrated: tasks.length };
    }
  };

  window.LaithSync = LaithSync;

  // تشغيل الترحيل التلقائي لمرة واحدة فقط بدون كيبورد أو Console
  window.addEventListener('load', () => {
    if (!localStorage.getItem('laith_migrated_v1')) {
      setTimeout(() => {
        LaithSync.migrateLocalToTables()
          .then(res => {
            localStorage.setItem('laith_migrated_v1', 'true');
            alert('✅ تم نقل البيانات الحالية بنجاح إلى الجداول الجديدة! (' + res.migrated + ' سجل)');
          })
          .catch(err => {
            console.error('خطأ في الترحيل التلقائي:', err);
          });
      }, 2000);
    }
  });
})();
