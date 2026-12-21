// Pegar este código en https://script.google.com desde la cuenta de flota
// IMPORTANTE: En Apps Script -> Configuración del proyecto -> Propiedades de secuencia de comandos,
// añade la propiedad:
//   AMBUFLEET_SECRET_TOKEN = <tu_clave_privada_larga>
// y pon esa misma clave en Ambu-lzflota -> Backup -> Token Secreto Drive/Email.
// Luego: Implementar -> Gestionar implementaciones -> Editar (lápiz) -> Nueva versión -> Implementar

function getConfiguredSecretToken() {
  return (
    PropertiesService.getScriptProperties().getProperty('AMBUFLEET_SECRET_TOKEN') ||
    ''
  );
}

function getOrCreateRootFolder() {
  var rootName = 'Ambu-lzflota';
  var rootFolders = DriveApp.getFoldersByName(rootName);
  return rootFolders.hasNext()
    ? rootFolders.next()
    : DriveApp.createFolder(rootName);
}

function sanitizeDriveName(raw, fallback) {
  var cleaned = String(raw || '')
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\.\./g, '_')
    .trim();
  return cleaned ? cleaned.slice(0, 120) : fallback;
}

function isValidEmailAddress(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
}

function isFileInsideFolder(file, rootFolder) {
  var rootId = rootFolder.getId();
  var queue = [];
  var parents = file.getParents();
  while (parents.hasNext()) {
    queue.push(parents.next());
  }
  var visited = {};
  var steps = 0;
  while (queue.length > 0 && steps < 25) {
    steps++;
    var folder = queue.shift();
    var fid = folder.getId();
    if (fid === rootId) return true;
    if (visited[fid]) continue;
    visited[fid] = true;
    var up = folder.getParents();
    while (up.hasNext()) {
      queue.push(up.next());
    }
  }
  return false;
}

function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var secretToken = getConfiguredSecretToken();
    if (!secretToken) {
      return ContentService.createTextOutput(
        JSON.stringify({
          ok: false,
          error:
            'Configura AMBUFLEET_SECRET_TOKEN en Propiedades de secuencia de comandos de Apps Script.',
        })
      ).setMimeType(ContentService.MimeType.JSON);
    }
    if (!payload.token || payload.token !== secretToken) {
      return ContentService.createTextOutput(
        JSON.stringify({ ok: false, error: 'Token secreto inválido o no configurado.' })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    var rootFolder = getOrCreateRootFolder();

    // 1. Envío de correo electrónico directo desde flotaambulz@gmail.com
    if (payload.action === 'send_email') {
      if (!payload.to || !payload.subject || !payload.body) {
        return ContentService.createTextOutput(
          JSON.stringify({ ok: false, error: 'Faltan campos de correo (to, subject, body).' })
        ).setMimeType(ContentService.MimeType.JSON);
      }
      if (!isValidEmailAddress(payload.to)) {
        return ContentService.createTextOutput(
          JSON.stringify({ ok: false, error: 'Dirección de correo electrónico no válida.' })
        ).setMimeType(ContentService.MimeType.JSON);
      }

      MailApp.sendEmail({
        to: String(payload.to).trim(),
        subject: String(payload.subject).slice(0, 200),
        body: String(payload.body),
        htmlBody: payload.htmlBody ? String(payload.htmlBody) : undefined,
        name: 'Ambu-lzflota (Flota)',
      });

      return ContentService.createTextOutput(
        JSON.stringify({
          ok: true,
          sentFrom: Session.getEffectiveUser().getEmail() || 'flotaambulz@gmail.com',
          rootFolderUrl: rootFolder.getUrl(),
        })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // 2. Obtener enlace directo de la carpeta Ambu-lzflota en Drive
    if (payload.action === 'get_folder') {
      return ContentService.createTextOutput(
        JSON.stringify({
          ok: true,
          rootFolderUrl: rootFolder.getUrl(),
        })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // 2d. Leer archivo privado por fileId (fotos/firmas/documentos almacenados en Drive como disco duro)
    if (payload.action === 'get_file' && payload.fileId) {
      var cleanFileId = String(payload.fileId).trim();
      if (!/^[a-zA-Z0-9_-]{10,100}$/.test(cleanFileId)) {
        return ContentService.createTextOutput(
          JSON.stringify({ ok: false, error: 'fileId inválido.' })
        ).setMimeType(ContentService.MimeType.JSON);
      }
      var targetFile = DriveApp.getFileById(cleanFileId);
      if (!isFileInsideFolder(targetFile, rootFolder)) {
        return ContentService.createTextOutput(
          JSON.stringify({ ok: false, error: 'Acceso denegado: el archivo no pertenece a la carpeta Ambu-lzflota.' })
        ).setMimeType(ContentService.MimeType.JSON);
      }
      var fileSize = targetFile.getSize();
      if (fileSize > 6 * 1024 * 1024) {
        return ContentService.createTextOutput(
          JSON.stringify({
            ok: false,
            error: 'Archivo demasiado grande (>6 MB) para vista previa inline.',
            fileUrl: targetFile.getUrl(),
          })
        ).setMimeType(ContentService.MimeType.JSON);
      }
      var fileBlob = targetFile.getBlob();
      var contentType = fileBlob.getContentType() || 'application/octet-stream';
      var b64 = Utilities.base64Encode(fileBlob.getBytes());
      return ContentService.createTextOutput(
        JSON.stringify({
          ok: true,
          fileId: cleanFileId,
          fileName: targetFile.getName(),
          mimeType: contentType,
          fileUrl: targetFile.getUrl(),
          dataUrl: 'data:' + contentType + ';base64,' + b64,
        })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // 2a. Crear u obtener subcarpeta exclusiva de una ambulancia
    if (payload.action === 'ensure_unit_folder' && payload.subfolder) {
      var safeUnitSubfolder = sanitizeDriveName(payload.subfolder, 'Unidad');
      var unitFolders = rootFolder.getFoldersByName(safeUnitSubfolder);
      var unitFolder = unitFolders.hasNext()
        ? unitFolders.next()
        : rootFolder.createFolder(safeUnitSubfolder);
      return ContentService.createTextOutput(
        JSON.stringify({
          ok: true,
          folderId: unitFolder.getId(),
          folderUrl: unitFolder.getUrl(),
          rootFolderUrl: rootFolder.getUrl(),
        })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // 2b. Registrar parte cerrado en Google Sheets (Base_Datos_Partes_Cerrados)
    if (payload.action === 'append_closed_report' && payload.record) {
      var sheetFileName = 'Base_Datos_Partes_Cerrados';
      var files = rootFolder.getFilesByName(sheetFileName);
      var ss;
      if (files.hasNext()) {
        ss = SpreadsheetApp.open(files.next());
      } else {
        ss = SpreadsheetApp.create(sheetFileName);
        var createdFile = DriveApp.getFileById(ss.getId());
        createdFile.moveTo(rootFolder);
        var initSheet = ss.getSheets()[0];
        initSheet.setName('Partes Cerrados');
        initSheet.appendRow([
          'ID',
          'Fecha Cierre',
          'Fecha Parte',
          'Unidad',
          'Matrícula',
          'Km',
          'Urgencia',
          'Reportado por',
          'Cerrado por',
          'Tipo Cierre',
          'Orden Taller',
          'Taller',
          'Resumen / Avería',
          'Anomalías',
          'Resolución',
        ]);
        initSheet.getRange(1, 1, 1, 15).setFontWeight('bold');
      }

      var r = payload.record;
      var sheet = ss.getSheetByName('Partes Cerrados') || ss.getSheets()[0];
      sheet.appendRow([
        r.id || '',
        r.closedAt || '',
        r.reportDate || '',
        r.ambulanceCode || '',
        r.plate || '',
        r.mileage || 0,
        r.urgency || '',
        r.reporterName || '',
        r.closedBy || '',
        r.closureType || '',
        r.linkedWorkOrderCode || '',
        r.workshopName || '',
        r.summary || '',
        Array.isArray(r.anomalies) ? r.anomalies.join(' | ') : '',
        r.resolution || '',
      ]);

      return ContentService.createTextOutput(
        JSON.stringify({
          ok: true,
          sheetUrl: ss.getUrl(),
          rootFolderUrl: rootFolder.getUrl(),
        })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // 2c. Respaldo gratuito de Partes Rápidos por Unidad (cuando Firestore agota cuota o falla)
    if (payload.action === 'submit_unit_report' && payload.report) {
      var repSheetName = 'Partes_Rapidos_Pendientes';
      var repFiles = rootFolder.getFilesByName(repSheetName);
      var repSs;
      if (repFiles.hasNext()) {
        repSs = SpreadsheetApp.open(repFiles.next());
      } else {
        repSs = SpreadsheetApp.create(repSheetName);
        var repCreated = DriveApp.getFileById(repSs.getId());
        repCreated.moveTo(rootFolder);
        var repInit = repSs.getSheets()[0];
        repInit.setName('Pendientes');
        repInit.appendRow([
          'ID',
          'Status',
          'Fecha',
          'CreatedAtIso',
          'AmbulanceId',
          'AmbulanceCode',
          'Matricula',
          'ReporterName',
          'Km',
          'ReportType',
          'Urgency',
          'Description',
        ]);
        repInit.getRange(1, 1, 1, 12).setFontWeight('bold');
      }
      var rep = payload.report;
      var repSheet = repSs.getSheetByName('Pendientes') || repSs.getSheets()[0];
      repSheet.appendRow([
        rep.id || '',
        'pending',
        rep.date || '',
        rep.createdAtIso || '',
        rep.ambulanceId || '',
        rep.ambulanceCode || '',
        rep.plate || '',
        rep.reporterName || '',
        rep.mileage || 0,
        rep.reportType || 'averia',
        rep.urgency || 'Prioritaria',
        rep.description || '',
      ]);
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true, sheetUrl: repSs.getUrl(), rootFolderUrl: rootFolder.getUrl() })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    if (payload.action === 'get_pending_unit_reports') {
      var pendFiles = rootFolder.getFilesByName('Partes_Rapidos_Pendientes');
      if (!pendFiles.hasNext()) {
        return ContentService.createTextOutput(
          JSON.stringify({ ok: true, reports: [] })
        ).setMimeType(ContentService.MimeType.JSON);
      }
      var pendSs = SpreadsheetApp.open(pendFiles.next());
      var pendSheet = pendSs.getSheetByName('Pendientes') || pendSs.getSheets()[0];
      var values = pendSheet.getDataRange().getValues();
      var pendingList = [];
      for (var i = 1; i < values.length; i++) {
        var row = values[i];
        if (String(row[1]) === 'pending' && row[0]) {
          pendingList.push({
            id: String(row[0]),
            status: 'pending',
            date: String(row[2] || ''),
            createdAtIso: String(row[3] || ''),
            ambulanceId: row[4] ? String(row[4]) : undefined,
            ambulanceCode: row[5] ? String(row[5]) : undefined,
            plate: String(row[6] || ''),
            reporterName: String(row[7] || ''),
            mileage: Number(row[8] || 0),
            reportType: String(row[9] || 'averia'),
            urgency: String(row[10] || 'Prioritaria'),
            description: String(row[11] || ''),
            photos: [],
          });
        }
      }
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true, reports: pendingList })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    if (payload.action === 'mark_unit_report_imported' && payload.reportId) {
      var markFiles = rootFolder.getFilesByName('Partes_Rapidos_Pendientes');
      if (markFiles.hasNext()) {
        var markSs = SpreadsheetApp.open(markFiles.next());
        var markSheet = markSs.getSheetByName('Pendientes') || markSs.getSheets()[0];
        var markValues = markSheet.getDataRange().getValues();
        for (var j = 1; j < markValues.length; j++) {
          if (String(markValues[j][0]) === String(payload.reportId)) {
            markSheet.getRange(j + 1, 2).setValue('imported');
            break;
          }
        }
      }
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // 2c. Búsqueda de código de barras EAN/UPC sin bloqueos CORS en navegador
    if (payload.action === 'lookup_barcode' && payload.code) {
      var cleanCode = String(payload.code).replace(/\D/g, '');
      if (cleanCode.length >= 8 && cleanCode.length <= 14) {
        try {
          var upcResp = UrlFetchApp.fetch(
            'https://api.upcitemdb.com/prod/trial/lookup?upc=' + encodeURIComponent(cleanCode),
            { muteHttpExceptions: true }
          );
          if (upcResp.getResponseCode() === 200) {
            var upcJson = JSON.parse(upcResp.getContentText());
            if (upcJson && upcJson.items && upcJson.items.length > 0) {
              var firstItem = upcJson.items[0];
              return ContentService.createTextOutput(
                JSON.stringify({
                  ok: true,
                  found: true,
                  title: firstItem.title || '',
                  brand: firstItem.brand || '',
                  category: firstItem.category || '',
                })
              ).setMimeType(ContentService.MimeType.JSON);
            }
          }
        } catch (lookupErr) {
          // continuar y responder found: false
        }
      }
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true, found: false })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // 3. Subida de archivos/fotos/backups organizados por subcarpeta
    var targetFolder = rootFolder;
    if (payload.subfolder) {
      var safeSubfolder = sanitizeDriveName(payload.subfolder, 'General');
      var subFolders = rootFolder.getFoldersByName(safeSubfolder);
      targetFolder = subFolders.hasNext()
        ? subFolders.next()
        : rootFolder.createFolder(safeSubfolder);
    }

    var decoded = Utilities.base64Decode(payload.base64);
    var blob = Utilities.newBlob(
      decoded,
      payload.mimeType || 'application/octet-stream',
      sanitizeDriveName(payload.fileName, 'archivo')
    );
    var file = targetFolder.createFile(blob);

    return ContentService.createTextOutput(
      JSON.stringify({
        ok: true,
        fileId: file.getId(),
        fileUrl: file.getUrl(),
        folderUrl: targetFolder.getUrl(),
        rootFolderUrl: rootFolder.getUrl(),
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}
