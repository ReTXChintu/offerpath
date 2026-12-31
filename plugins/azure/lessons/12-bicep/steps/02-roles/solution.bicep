param location string = resourceGroup().location
param env string = 'dev'
param storageName string = 'stfilesdev'

var blobDataReader = '2a2b9908-6ea1-4ae2-8e65-a410df84e7d1'
var queueMessageProcessor = '8a0f0c08-91a1-4084-bc3d-661d67233fed'

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' existing = {
  name: storageName

  resource blobService 'blobServices' existing = {
    name: 'default'

    resource uploads 'containers' existing = {
      name: 'uploads'
    }
  }

  resource queueService 'queueServices' existing = {
    name: 'default'

    resource jobs 'queues' existing = {
      name: 'jobs'
    }
  }
}

// storage::blobService::uploads is the container, storage::queueService::jobs the queue.

resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'id-files-${env}'
  location: location
}

resource canRead 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage::blobService::uploads.id, identity.id, blobDataReader)
  scope: storage::blobService::uploads
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', blobDataReader)
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource canTakeJobs 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage::queueService::jobs.id, identity.id, queueMessageProcessor)
  scope: storage::queueService::jobs
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', queueMessageProcessor)
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

output clientId string = identity.properties.clientId
