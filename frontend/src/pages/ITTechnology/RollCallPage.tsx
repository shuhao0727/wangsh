import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ChevronRight, Laptop, Settings2, Volume2 } from 'lucide-react';
import ClassSelector from './ClassSelector';
import RollCallPlayer from './RollCallPlayer';
import type { DianmingClass } from '@/services/xxjs/dianming';
import useAuth from '@hooks/useAuth';
import { canAccessRoles, IT_TECHNOLOGY_MANAGEMENT_ROLES } from '@components/Auth/roleAccess';
import './ITTechnology.css';

export default function RollCallPage() {
  const navigate = useNavigate();
  const auth = useAuth();
  const [currentClass, setCurrentClass] = useState<DianmingClass | null>(null);
  const canManageIT = canAccessRoles(auth.user?.role_code, IT_TECHNOLOGY_MANAGEMENT_ROLES);

  return (
    <div className="ws-embedded-controls flex h-screen min-h-0 flex-col overflow-hidden">
      <div className="it-technology-page it-directory-viewport min-h-0 flex-1">
        <div className="it-directory-shell">
          {currentClass ? (
            <RollCallPlayer record={currentClass} onBack={() => setCurrentClass(null)} />
          ) : (
            <div className="it-rollcall-workspace">
              <header className="it-rollcall-header">
                <nav aria-label="点名导航" className="it-rollcall-breadcrumb">
                  <Button
                    variant="ghost"
                    className="it-rollcall-back-btn"
                    onClick={() => navigate('/it-technology')}
                  >
                    <Laptop className="h-3.5 w-3.5" aria-hidden="true" />
                    信息技术
                  </Button>
                  <ChevronRight className="h-3.5 w-3.5 text-text-tertiary" aria-hidden="true" />
                  <span className="it-rollcall-current" aria-current="page">
                    <span className="it-rollcall-current-icon" aria-hidden="true">
                      <Volume2 className="h-3.5 w-3.5" />
                    </span>
                    随机点名
                  </span>
                </nav>
                {canManageIT && (
                  <Button variant="outline" onClick={() => navigate('/admin/it-technology?view=dianming')}>
                    <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                    管理班级名单
                  </Button>
                )}
              </header>
              <div className="it-rollcall-body">
                <ClassSelector onSelect={setCurrentClass} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
