@description('Where everything goes')
param location string = resourceGroup().location

@allowed(['dev', 'prod'])
param env string = 'dev'

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'stfiles${env}${uniqueString(resourceGroup().id)}'
  location: location
  kind: 'StorageV2'
  sku: {
    name: env == 'prod' ? 'Standard_ZRS' : 'Standard_LRS'
  }
  properties: {
    allowBlobPublicAccess: false
    allowSharedKeyAccess: false
    minimumTlsVersion: 'TLS1_2'
  }
}

resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: storage
  name: 'default'
}

resource uploads 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobService
  name: 'uploads'
}

output blobUrl string = storage.properties.primaryEndpoints.blob
