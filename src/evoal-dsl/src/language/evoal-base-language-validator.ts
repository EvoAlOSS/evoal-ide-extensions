import type { ValidationAcceptor, ValidationChecks } from 'langium';
import type { AttributeDefinition, EvoalBaseLanguageAstType, Instance, TypeDefinition } from './generated/ast.js';
import type { EvoalBaseLanguageServices } from './evoal-base-language-module.js';

/**
 * Register custom validation checks.
 */
export function registerValidationChecks(services: EvoalBaseLanguageServices) {
    const registry = services.validation.ValidationRegistry;
    const validator = services.validation.EvoalBaseLanguageValidator;
    const checks: ValidationChecks<EvoalBaseLanguageAstType> = {
        Instance : validator.checkInstanceAttributeDefinitions
    };
    registry.register(checks, validator);
}

/**
 * Implementation of custom validations.
 */
export class EvoalBaseLanguageValidator {

    checkInstanceAttributeDefinitions(instance: Instance, accept: ValidationAcceptor): void {
        const typeDef = instance.definition?.ref;
        if (!typeDef) return;
    
        const allowedDefs = new Set<AttributeDefinition>(this.getAllAttributes(typeDef));
        const allowedNames = new Set(Array.from(allowedDefs).map(def => def.name));
        console.log('AllowedDefs for type', typeDef.name, ':', Array.from(allowedDefs).map(d => d.name));
        for (const attr of instance.attributes) {
            const attrDef = attr.definition?.ref;
            if (attrDef && !allowedNames.has(attrDef.name)) {
                accept('error',
                    `Attribute ${attrDef.name} is not defined in type ${typeDef.name} or its supertypes.`,
                    { node: attr, property: 'definition' }
                );
            }
        }
    }

    getAllAttributes(typeDef: TypeDefinition): AttributeDefinition[] {
        const result: AttributeDefinition[] = [];
        const visited = new Set<TypeDefinition>();
    
        function collect(current: TypeDefinition | undefined) {
            if (!current || visited.has(current)) return;
            visited.add(current);
            console.log(current.$type);
    
            if (Array.isArray(current.attributes)) {
                result.push(...current.attributes);
            } else {
                console.log("attributes are not an array");
                console.log(current.$type);
            }
    
            collect(current.superType?.ref);
        }
    
        collect(typeDef);
        return result;
    }

    /*checkOrExpressionDoesSomething(orExpression: OrExpression, accept: ValidationAcceptor): void {
        if (orExpression.subExpressions) {
            if (true) {
                accept('warning', 'Person name should start with a capital.', { node: orExpression, property: 'subExpressions' });
            }
        }
    }*/

}
