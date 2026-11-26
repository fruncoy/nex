import React, { useState } from 'react'
import { XtrasDispatchBoard } from './XtrasDispatchBoard'
import { XtrasClients } from './XtrasClients'
import { XtrasStaff } from './XtrasStaff'
import { XtrasRateCards } from './XtrasRateCards'
import { XtrasReports } from './XtrasReports'

type XtrasTab = 'dispatch' | 'clients' | 'staff' | 'rate-cards' | 'reports'

const tabs: { id: XtrasTab; label: string }[] = [
  { id: 'dispatch',   label: 'Dispatch' },
  { id: 'clients',    label: 'Clients' },
  { id: 'staff',      label: 'Staff' },
  { id: 'rate-cards', label: 'Rate Cards' },
  { id: 'reports',    label: 'Reports' },
]

export function Xtras() {
  const [activeTab, setActiveTab] = useState<XtrasTab>('dispatch')

  return (
    <div className="flex flex-col h-full">
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="flex overflow-x-auto">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-5 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'border-nestalk-primary text-nestalk-primary'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        {activeTab === 'dispatch'   && <XtrasDispatchBoard />}
        {activeTab === 'clients'    && <XtrasClients />}
        {activeTab === 'staff'      && <XtrasStaff />}
        {activeTab === 'rate-cards' && <XtrasRateCards />}
        {activeTab === 'reports'    && <XtrasReports />}
      </div>
    </div>
  )
}
