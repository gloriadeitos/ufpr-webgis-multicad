import openpyxl
wb = openpyxl.load_workbook(
    'D:/dev/ufpr-webgis-multicad/public/Produtos/Monografias/monografia.xlsx')
for sh in wb.sheetnames:
    ws = wb[sh]
    data = {}
    for row in ws.iter_rows(values_only=True):
        if row[1] and row[2]:
            data[str(row[1])] = row[2]
        if row[4] and row[5]:
            data[str(row[4])] = row[5]
    print(sh,
          'lat=' + str(data.get('Latitude', '?')),
          'lon=' + str(data.get('Longitude', '?')),
          'UTM_N=' + str(data.get('UTM (N)', '?')),
          'UTM_E=' + str(data.get('UTM (E)', '?')),
          'PTL_X=' + str(data.get('PTL (X)', '?')),
          'PTL_Y=' + str(data.get('PTL(Y)', '?')),
          'H=' + str(data.get('Altitude Normal (m)', '?')))
