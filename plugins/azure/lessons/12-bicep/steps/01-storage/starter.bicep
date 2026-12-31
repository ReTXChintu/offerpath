param env string = 'dev'

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'st-files-${env}'
  location: 'centralindia'
  kind: 'StorageV2'
  sku: {
    name: 'Standard_LRS'
  }
}
