import {
  AppWindow,
  Cloud,
  Globe,
  Layers,
  LayoutDashboard,
  PenTool,
  Server,
  ShoppingBag,
  Sparkles,
  type LucideProps,
} from 'lucide-react';

interface ServiceIconProps extends LucideProps {
  serviceId: string;
}

export function ServiceIcon({
  serviceId,
  className = 'h-5 w-5 text-gold',
  ...rest
}: ServiceIconProps) {
  switch (serviceId) {
    case 'website-development':
      return <Globe className={className} aria-hidden="true" {...rest} />;
    case 'web-application-development':
      return <AppWindow className={className} aria-hidden="true" {...rest} />;
    case 'full-stack-development':
      return <Layers className={className} aria-hidden="true" {...rest} />;
    case 'ecommerce-development':
      return <ShoppingBag className={className} aria-hidden="true" {...rest} />;
    case 'ui-ux-design':
      return <PenTool className={className} aria-hidden="true" {...rest} />;
    case 'ai-powered-applications':
      return <Sparkles className={className} aria-hidden="true" {...rest} />;
    case 'admin-dashboard-development':
      return (
        <LayoutDashboard className={className} aria-hidden="true" {...rest} />
      );
    case 'api-backend-services':
      return <Server className={className} aria-hidden="true" {...rest} />;
    case 'deployment-cloud-services':
      return <Cloud className={className} aria-hidden="true" {...rest} />;
    default:
      return <Layers className={className} aria-hidden="true" {...rest} />;
  }
}
